//! Credenciais das fontes: AES-256-GCM, presas ao tenant e à fonte (AAD),
//! para que um valor copiado para outra linha não possa ser decifrado.
use aes_gcm::{Aes256Gcm, Key, KeyInit, Nonce, aead::{Aead, Payload}};
use anyhow::{Context, Result, anyhow};
use base64::{Engine, engine::general_purpose::STANDARD};
use sha2::{Digest, Sha256};
use uuid::Uuid;

#[derive(Clone)]
pub struct Crypto(Aes256Gcm);

impl Crypto {
    pub fn from_base64(key: &str) -> Result<Self> {
        let key = STANDARD.decode(key.trim()).context("CDP_MASTER_KEY não é base64")?;
        if key.len() != 32 {
            return Err(anyhow!("CDP_MASTER_KEY precisa ter 32 bytes"));
        }
        Ok(Self(Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&key))))
    }

    pub fn encrypt(&self, tenant: Uuid, source: Uuid, plain: &[u8]) -> Result<Vec<u8>> {
        let nonce: [u8; 12] = rand::random();
        let aad = aad(tenant, source);
        let sealed = self.0
            .encrypt(Nonce::from_slice(&nonce), Payload { msg: plain, aad: &aad })
            .map_err(|_| anyhow!("falha ao cifrar"))?;
        Ok([nonce.as_slice(), &sealed].concat())
    }

    pub fn decrypt(&self, tenant: Uuid, source: Uuid, data: &[u8]) -> Result<Vec<u8>> {
        let (nonce, sealed) = data.split_at_checked(12).context("credencial corrompida")?;
        let aad = aad(tenant, source);
        self.0
            .decrypt(Nonce::from_slice(nonce), Payload { msg: sealed, aad: &aad })
            .map_err(|_| anyhow!("não foi possível decifrar a credencial"))
    }
}

fn aad(tenant: Uuid, source: Uuid) -> Vec<u8> {
    [tenant.as_bytes().as_slice(), source.as_bytes()].concat()
}

pub fn sha256_hex(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn new_api_key() -> String {
    let bytes: [u8; 32] = rand::random();
    format!("cdp_{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credential_is_bound_to_its_source() {
        let c = Crypto::from_base64(&STANDARD.encode([7u8; 32])).unwrap();
        let (t, s) = (Uuid::new_v4(), Uuid::new_v4());
        let sealed = c.encrypt(t, s, b"segredo").unwrap();
        assert_eq!(c.decrypt(t, s, &sealed).unwrap(), b"segredo");
        assert!(c.decrypt(t, Uuid::new_v4(), &sealed).is_err());
    }
}
