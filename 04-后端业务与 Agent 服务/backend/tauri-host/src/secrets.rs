//! 本机凭据文件存储，用来替代系统钥匙串（macOS Keychain / Windows Credential Manager）。
//!
//! 为什么不用钥匙串：桌面端目前是 ad-hoc 签名，每次重建 cdhash 都会变，macOS 的
//! Keychain ACL 随之失配，于是每次启动都要用户输入登录密码（"影序想要访问你的
//! 钥匙串中的密钥"）。改为应用数据目录下的 0600 文件后，行为跨平台一致，
//! 只有当前系统用户可读，且不再弹系统对话框。
//!
//! 文件：`<app_support_dir>/credentials.json`，键为 `命名空间/名称`。

use std::collections::BTreeMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

static STORE_LOCK: Mutex<()> = Mutex::new(());

fn store_path() -> Result<PathBuf, String> {
    let dir = crate::app_support_dir().ok_or_else(|| "无法定位本机凭据目录。".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|_| "无法创建本机凭据目录。".to_string())?;
    Ok(dir.join("credentials.json"))
}

fn load() -> Result<BTreeMap<String, String>, String> {
    let path = store_path()?;
    match std::fs::read(&path) {
        Ok(bytes) => {
            if bytes.is_empty() {
                return Ok(BTreeMap::new());
            }
            serde_json::from_slice(&bytes).map_err(|_| "本机凭据文件损坏。".to_string())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(BTreeMap::new()),
        Err(_) => Err("无法读取本机凭据文件。".to_string()),
    }
}

fn persist(map: &BTreeMap<String, String>) -> Result<(), String> {
    let path = store_path()?;
    let data = serde_json::to_vec(map).map_err(|_| "无法序列化本机凭据。".to_string())?;
    let tmp = path.with_extension("json.tmp");
    {
        let mut file =
            std::fs::File::create(&tmp).map_err(|_| "无法写入本机凭据文件。".to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = file.set_permissions(std::fs::Permissions::from_mode(0o600));
        }
        file.write_all(&data)
            .map_err(|_| "无法写入本机凭据文件。".to_string())?;
    }
    std::fs::rename(&tmp, &path).map_err(|_| "无法保存本机凭据文件。".to_string())?;
    Ok(())
}

/// 读取一条凭据；不存在返回 Ok(None)。
pub fn get(key: &str) -> Result<Option<String>, String> {
    let _guard = STORE_LOCK
        .lock()
        .map_err(|_| "本机凭据存储不可用。".to_string())?;
    Ok(load()?.get(key).cloned())
}

/// 写入或覆盖一条凭据。
pub fn set(key: &str, value: &str) -> Result<(), String> {
    let _guard = STORE_LOCK
        .lock()
        .map_err(|_| "本机凭据存储不可用。".to_string())?;
    let mut map = load()?;
    map.insert(key.to_string(), value.to_string());
    persist(&map)
}

/// 删除一条凭据；不存在也视为成功。
pub fn remove(key: &str) -> Result<(), String> {
    let _guard = STORE_LOCK
        .lock()
        .map_err(|_| "本机凭据存储不可用。".to_string())?;
    let mut map = load()?;
    if map.remove(key).is_some() {
        persist(&map)?;
    }
    Ok(())
}
