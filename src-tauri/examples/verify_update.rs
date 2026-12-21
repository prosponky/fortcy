//! Check each installer with the same public key embedded in Fortcy.
use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use std::{env, error::Error, fs};

fn decode(text: &str) -> Result<String, Box<dyn Error>> {
    Ok(String::from_utf8(STANDARD.decode(text.trim())?)?)
}

fn main() -> Result<(), Box<dyn Error>> {
    let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json"))?;
    let key = config["plugins"]["updater"]["pubkey"]
        .as_str()
        .ok_or("Missing updater key")?;
    let public = PublicKey::decode(&decode(key)?)?;
    let mut files = env::args().skip(1).peekable();
    if files.peek().is_none() {
        return Err("Specify at least one installer".into());
    }
    for path in files {
        let signature = Signature::decode(&decode(&fs::read_to_string(format!("{path}.sig"))?)?)?;
        public.verify(&fs::read(&path)?, &signature, false)?;
        println!("Verified {path}");
    }
    Ok(())
}
