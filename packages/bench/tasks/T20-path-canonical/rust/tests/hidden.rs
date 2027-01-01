use task_path::canonicalize_posix;

#[test]
fn posix_canonical_cases() {
    assert_eq!(canonicalize_posix(""), ".");
    assert_eq!(canonicalize_posix("."), ".");
    assert_eq!(canonicalize_posix("./a/.."), ".");
    assert_eq!(canonicalize_posix("/"), "/");
    assert_eq!(canonicalize_posix("///"), "/");
    assert_eq!(canonicalize_posix("/../../"), "/");
    assert_eq!(canonicalize_posix("/a/./b/../../c/"), "/c");
    assert_eq!(canonicalize_posix("a/b/../../.."), "..");
    assert_eq!(canonicalize_posix("../a/../b/./c/"), "../b/c");
    assert_eq!(canonicalize_posix("../../a/.."), "../..");
}
