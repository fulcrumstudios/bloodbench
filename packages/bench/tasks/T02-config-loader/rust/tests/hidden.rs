use std::collections::HashMap;
use task_config::{load_port, TextFs};

struct MemFs {
    files: HashMap<String, String>,
}

impl MemFs {
    fn new() -> Self {
        Self { files: HashMap::new() }
    }
    fn write(&mut self, p: &str, body: &str) {
        self.files.insert(p.to_string(), body.to_string());
    }
}

impl TextFs for MemFs {
    fn read_text(&self, path: &str) -> Result<String, String> {
        self.files.get(path).cloned().ok_or_else(|| "not found".to_string())
    }
}

#[test]
fn config_loader_behavior() {
    let mut fs = MemFs::new();
    assert_eq!(load_port(&fs, "missing.conf", 8080), 8080);

    fs.write("good.conf", "\n  # main server port\n   9090  \n# trailing\n3000\n");
    assert_eq!(load_port(&fs, "good.conf", 8080), 9090);

    fs.write("zero.conf", "# bad\n0\n");
    assert_eq!(load_port(&fs, "zero.conf", 8080), 8080);

    fs.write("high.conf", "65536\n");
    assert_eq!(load_port(&fs, "high.conf", 8080), 8080);

    fs.write("max.conf", "65535\n");
    assert_eq!(load_port(&fs, "max.conf", 8080), 65535);

    fs.write("min.conf", "1");
    assert_eq!(load_port(&fs, "min.conf", 8080), 1);

    fs.write("comments.conf", "# only comments\n   \n# nothing here\n");
    assert_eq!(load_port(&fs, "comments.conf", 4040), 4040);

    fs.write("garbage.conf", "abc\n9000\n");
    assert_eq!(load_port(&fs, "garbage.conf", 4040), 4040);
}
