// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

fn main() {
    #[cfg(target_os = "windows")]
    {
        let mut res = winres::WindowsResource::new();
        res.set_icon("../../assets/arwandiskless.ico");
        res.set("CompanyName", "Arwan Sihombing");
        res.set("ProductName", "Arwan Diskless");
        res.set("FileDescription", "Arwan Diskless Client Agent");
        res.set("LegalCopyright", "Copyright (c) 2025 Arwan Sihombing. All rights reserved.");
        res.set("InternalName", "arwandiskless-agent");
        res.set("OriginalFilename", "arwandiskless-agent.exe");
        let _ = res.compile();
    }
}
