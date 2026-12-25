// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

fn main() {
    #[cfg(target_os = "windows")]
    {
        let mut res = winres::WindowsResource::new();
        res.set("CompanyName", "Arwan Sihombing");
        res.set("ProductName", "Arwan Diskless");
        res.set("FileDescription", "Arwan Diskless Server Service");
        res.set("LegalCopyright", "Copyright (c) 2025 Arwan Sihombing. All rights reserved.");
        res.set("InternalName", "arwandiskless-server");
        res.set("OriginalFilename", "arwandiskless-server.exe");
        let _ = res.compile();
    }
}
