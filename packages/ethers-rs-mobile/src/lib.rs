#![warn(missing_debug_implementations, missing_docs, rust_2018_idioms, unreachable_pub)]
#![deny(broken_intra_doc_links)]
#![doc(test(
    no_crate_inject,
    attr(deny(warnings, rust_2018_idioms), allow(dead_code, unused_variables))
))]

//! # Complete Ethereum & Celo library and wallet implementation.
//!
//! > ethers-rs is a port of [ethers-js](https://github.com/ethers-io/ethers.js) in Rust.
//!
//! ## Quickstart: `prelude`
//!
//! A prelude is provided which imports all the important data types and traits for you. Use this
//! when you want to quickly bootstrap a new project.
//!
//! ```no_run
//! # #[allow(unused)]
//! use ethers::prelude::*;
//! ```
//!
//! Examples on how you can use the types imported by the prelude can be found in
//! the [`examples` directory of the repository](https://github.com/gakonst/ethers-rs/tree/master/examples)
//! and in the `tests/` directories of each crate.
//!
//! # Quick explanation of each module in ascending order of abstraction
//!
//! ## `core`
//!
//! Contains all the [necessary data structures](core::types) for interacting
//! with Ethereum, along with cryptographic utilities for signing and verifying
//! ECDSA signatures on `secp256k1`. Bindings to the Solidity compiler, Anvil and `ganache-cli`
//! are also provided as helpers. To simplify your imports, consider using the re-exported
//! modules described in the next subsection.
//!
//! ## `utils`, `types`, `abi`
//!
//! These are re-exports of the [`utils`], [`types`] and [`abi`] modules from the `core` crate
//!
//! ## `providers`
//!
//! Ethereum nodes expose RPC endpoints (by default at `localhost:8545`). You can connect
//! to them by using the [`Provider`]. The provider instance
//! allows you to issue requests to the node which involve querying the state of Ethereum or
//! broadcasting transactions with unlocked accounts on the node.
//!
//! ## `signers`
//!
//! This module provides a [`Signer`] trait which can be used for signing messages
//! or transactions. A [`Wallet`] type is implemented which can be used with a
//! raw private key, or a YubiHSM2. We also provide Ledger support.
//!
//! ## `contract`
//!
//! Interacting with Ethereum is not restricted to sending or receiving funds. It also involves
//! using smart contracts, which can be thought of as programs with persistent storage.
//!
//! Interacting with a smart contract requires broadcasting carefully crafted
//! [transactions](core::types::TransactionRequest) where the `data` field contains
//! the [function's
//! selector](https://ethereum.stackexchange.com/questions/72363/what-is-a-function-selector)
//! along with the arguments of the called function. This module provides the
//! [`Contract`] and [`ContractFactory`] abstractions so that you do not have to worry about that.
//! It also provides typesafe bindings via the [`abigen`] macro and the [`Abigen` builder].
//!
//! ## `middleware`
//!
//! In order to keep the ethers architecture as modular as possible, providers define a
//! [`Middleware`] trait which defines all the methods to interact with an Ethereum node. By
//! implementing the middleware trait, you are able to override the default behavior of methods and
//! do things such as using other gas oracles, escalating your transactions' gas prices, or signing
//! your transactions with a [`Signer`]. The middleware architecture allows users to either use one
//! of the existing middleware, or they are free to write on of their own.
//!
//! [`Provider`]: providers::Provider
//! [`Middleware`]: providers::Middleware
//! [`Wallet`]: signers::Wallet
//! [`Signer`]: signers::Signer
//! [`ContractFactory`]: contract::ContractFactory
//! [`Contract`]: contract::Contract
//! [`abigen`]: ./contract/macro.abigen.html
//! [`Abigen` builder]: contract::Abigen
//! [`utils`]: core::utils
//! [`abi`]: core::abi
//! [`types`]: core::types

use k256::{
    ecdsa::{
        signature::{Signer, Verifier},
        Signature, SigningKey, VerifyingKey,
    },
    FieldBytes,
};
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[cfg(feature = "console_error_panic_hook")]
extern crate console_error_panic_hook;

/// 钱包结构体
#[derive(Debug, Serialize, Deserialize)]
pub struct WalletData {
    private_key: String,
    public_key: String,
    address: String,
}

/// WASM 导出的钱包结构体
#[derive(Debug)]
#[wasm_bindgen]
pub struct Wallet {
    private_key: String,
    public_key: String,
    address: String,
}

#[wasm_bindgen]
impl Wallet {
    /// 构造函数
    #[wasm_bindgen(constructor)]
    pub fn new(private_key: &str) -> Result<Wallet, JsValue> {
        let priv_bytes = hex::decode(private_key).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let field_bytes = FieldBytes::from_slice(&priv_bytes);
        let signing_key =
            SigningKey::from_bytes(field_bytes).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let verify_key = VerifyingKey::from(&signing_key);
        let public_key = verify_key.to_encoded_point(false);
        let pubkey_bytes = public_key.as_bytes();
        let hash = keccak256(&pubkey_bytes[1..]);
        let address = format!("0x{}", hex::encode(&hash[12..]));
        Ok(Wallet {
            private_key: private_key.to_string(),
            public_key: hex::encode(pubkey_bytes),
            address,
        })
    }

    /// 获取钱包地址
    pub fn get_address(&self) -> String {
        self.address.clone()
    }

    /// 获取公钥
    pub fn get_public_key(&self) -> String {
        self.public_key.clone()
    }

    /// 签名消息
    pub fn sign_message(&self, message: &str) -> Result<String, JsValue> {
        let priv_bytes =
            hex::decode(&self.private_key).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let field_bytes = FieldBytes::from_slice(&priv_bytes);
        let signing_key =
            SigningKey::from_bytes(field_bytes).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let message_hash = keccak256(message.as_bytes());
        let signature: Signature = signing_key.sign(&message_hash);
        Ok(hex::encode(signature.to_vec()))
    }

    /// 验证签名
    pub fn verify_signature(&self, message: &str, signature: &str) -> Result<bool, JsValue> {
        let pub_bytes =
            hex::decode(&self.public_key).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let verify_key = VerifyingKey::from_sec1_bytes(&pub_bytes)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let message_hash = keccak256(message.as_bytes());
        let sig_bytes = hex::decode(signature).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let sig_arr: [u8; 64] =
            sig_bytes.try_into().map_err(|_| JsValue::from_str("signature must be 64 bytes"))?;
        let signature = Signature::from_bytes((&sig_arr).into())
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        Ok(verify_key.verify(&message_hash, &signature).is_ok())
    }
}

/// 生成新钱包
#[wasm_bindgen]
pub fn generate_wallet() -> Result<String, JsValue> {
    let signing_key = SigningKey::random(&mut OsRng);
    let verify_key = VerifyingKey::from(&signing_key);
    let public_key = verify_key.to_encoded_point(false);
    let pubkey_bytes = public_key.as_bytes();
    let hash = keccak256(&pubkey_bytes[1..]);
    let address = format!("0x{}", hex::encode(&hash[12..]));
    let wallet_data = WalletData {
        private_key: hex::encode(signing_key.to_bytes()),
        public_key: hex::encode(pubkey_bytes),
        address,
    };
    serde_json::to_string(&wallet_data).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// 直接导出一个签名函数（静态工具函数）
#[wasm_bindgen]
pub fn sign_message(private_key: &str, message: &str) -> Result<String, JsValue> {
    let priv_bytes = hex::decode(private_key).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let field_bytes = FieldBytes::from_slice(&priv_bytes);
    let signing_key =
        SigningKey::from_bytes(field_bytes).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let message_hash = keccak256(message.as_bytes());
    let signature: Signature = signing_key.sign(&message_hash);
    Ok(hex::encode(signature.to_vec()))
}

/// 验证签名（静态工具函数）
#[wasm_bindgen]
pub fn verify_signature(public_key: &str, message: &str, signature: &str) -> Result<bool, JsValue> {
    let pub_bytes = hex::decode(public_key).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let verify_key =
        VerifyingKey::from_sec1_bytes(&pub_bytes).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let message_hash = keccak256(message.as_bytes());
    let sig_bytes = hex::decode(signature).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let sig_arr: [u8; 64] =
        sig_bytes.try_into().map_err(|_| JsValue::from_str("signature must be 64 bytes"))?;
    let signature =
        Signature::from_bytes((&sig_arr).into()).map_err(|e| JsValue::from_str(&e.to_string()))?;
    Ok(verify_key.verify(&message_hash, &signature).is_ok())
}

/// Keccak256 哈希函数
#[wasm_bindgen]
pub fn keccak256(input: &[u8]) -> Vec<u8> {
    use tiny_keccak::{Hasher, Keccak};
    let mut hasher = Keccak::v256();
    hasher.update(input);
    let mut output = [0u8; 32];
    hasher.finalize(&mut output);
    output.to_vec()
}

/// 简单的问候函数用于测试
#[wasm_bindgen]
pub fn greet(name: &str) -> String {
    format!("Hello, {}! Welcome to ethers-rs WASM!", name)
}

/// 初始化函数
#[wasm_bindgen]
pub fn init_panic_hook() {
    #[cfg(feature = "console_error_panic_hook")]
    console_error_panic_hook::set_once();
}
