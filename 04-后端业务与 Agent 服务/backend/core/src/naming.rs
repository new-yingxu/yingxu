use crate::{CoreError, CoreResult, fsops, video};
use serde::Serialize;
use std::{
    collections::BTreeSet,
    io::{BufReader, Read},
    path::Path,
};

#[derive(Default, Serialize)]
pub struct NamingHints {
    pub date: Option<String>,
    pub device: Option<String>,
    pub kind: Option<&'static str>,
    pub location: Option<String>,
    pub event: Option<String>,
    pub clues: Vec<String>,
}

fn unique<T: Ord>(values: BTreeSet<T>) -> Option<T> {
    if values.len() == 1 {
        values.into_iter().next()
    } else {
        None
    }
}

fn date(value: &str) -> Option<String> {
    let prefix = value.get(..10)?.replace(':', "-");
    chrono::NaiveDate::parse_from_str(&prefix, "%Y-%m-%d")
        .ok()
        .map(|day| day.to_string())
}

fn label(value: &str) -> Option<String> {
    let value = value.trim();
    (!value.is_empty()
        && value.chars().count() <= 64
        && !value
            .chars()
            .any(|c| c.is_control() || "/\\:*?\"<>|".contains(c))
        && !matches!(value, "." | ".."))
    .then(|| value.to_owned())
}

/// 只从获准来源读取有限样本的元数据。位置和事件只使用显式标记或文件名线索。
pub fn collect(source: &Path) -> CoreResult<NamingHints> {
    let report = fsops::backup_scan_report(source)?;
    let root = if source.is_dir() {
        source
    } else {
        source
            .parent()
            .ok_or_else(|| CoreError::new("INVALID_SOURCE", "来源缺少父目录"))?
    };
    let dir = fsops::SafeDir::open(root)?;
    let kinds: BTreeSet<_> = report.files.iter().map(|f| f.kind.as_str()).collect();
    let mut hints = NamingHints {
        kind: match kinds.len() {
            0 => None,
            1 if kinds.contains("photo") => Some("照片"),
            1 if kinds.contains("video") => Some("视频"),
            1 => Some("其他"),
            _ => Some("混合"),
        },
        ..Default::default()
    };
    let mut dates = BTreeSet::new();
    let mut devices = BTreeSet::new();
    let mut locations = BTreeSet::new();
    let mut events = BTreeSet::new();
    let mut clues = BTreeSet::new();
    for name in source
        .file_name()
        .into_iter()
        .chain(
            report
                .files
                .iter()
                .take(24)
                .flat_map(|file| file.relative.iter()),
        )
        .filter_map(|name| name.to_str())
    {
        let stem = Path::new(name)
            .file_stem()
            .and_then(|v| v.to_str())
            .unwrap_or(name);
        if let Some(value) = stem.strip_prefix("地点：").and_then(label) {
            locations.insert(value);
        } else if let Some(value) = stem.strip_prefix("事件：").and_then(label) {
            events.insert(value);
        }
        if clues.len() < 12
            && stem.chars().any(char::is_alphabetic)
            && let Some(clue) = label(stem)
        {
            clues.insert(clue);
        }
    }
    for item in report
        .files
        .iter()
        .filter(|f| matches!(f.kind.as_str(), "photo" | "video"))
        .take(12)
    {
        let Ok(mut file) = dir.read(&item.relative) else {
            continue;
        };
        if item.kind == "video" && video::is_supported_container(&item.relative) {
            if let Some(value) = video::probe(&mut file, item.fingerprint.bytes)
                .ok()
                .and_then(|meta| meta.created_at)
                .and_then(|value| date(&value))
            {
                dates.insert(value);
            }
        } else if item.kind == "photo" {
            let mut reader = BufReader::new(file.take(2 * 1024 * 1024));
            if let Ok(exif) = exif::Reader::new().read_from_container(&mut reader) {
                if let Some(value) = exif
                    .get_field(exif::Tag::DateTimeOriginal, exif::In::PRIMARY)
                    .and_then(|f| date(&f.display_value().to_string()))
                {
                    dates.insert(value);
                }
                if let Some(value) = exif
                    .get_field(exif::Tag::Model, exif::In::PRIMARY)
                    .and_then(|f| label(f.display_value().to_string().trim_matches('"')))
                {
                    devices.insert(value);
                }
            }
        }
    }
    hints.date = unique(dates);
    hints.device = unique(devices);
    hints.location = unique(locations);
    hints.event = unique(events);
    hints.clues = clues.into_iter().collect();
    Ok(hints)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_names_are_used_without_sending_parent_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap().join("地点：杭州");
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("事件：春游.jpg"), b"photo fixture").unwrap();
        std::fs::write(root.join("clip.mp4"), b"video fixture").unwrap();
        let result = collect(&root).unwrap();
        assert_eq!(result.kind, Some("混合"));
        assert_eq!(result.location.as_deref(), Some("杭州"));
        assert_eq!(result.event.as_deref(), Some("春游"));
        assert!(result.clues.iter().all(|clue| !clue.contains('/')));
        assert_eq!(result.date, None);
    }
}
