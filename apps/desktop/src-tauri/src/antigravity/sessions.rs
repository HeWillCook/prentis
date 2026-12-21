use super::*;

// Only a native, live handle establishes continuity. Never accept a CLI
// conversation ID from imported project files, the renderer or the model.
#[derive(PartialEq)]
pub struct Scope {
    subject: String,
    boundary: [u8; 32],
    library: Value,
}
impl Scope {
    pub fn new(share: &Value, prompt: &Value, folder: Value) -> Result<Self> {
        let subject = crate::subjects::key(&share["id"])?.to_owned();
        let thread = crate::subjects::key(&share["thread"])?;
        let boundary = Sha256::digest(
            json!([
                thread,
                share["model"],
                share["install"],
                share["refs"],
                prompt["excerpts"],
                prompt["subject"],
                folder
            ])
            .to_string(),
        )
        .into();
        Ok(Self {
            subject,
            boundary,
            library: prompt["library"]["version"].clone(),
        })
    }

    pub fn after_notes(&mut self, library: &Value) {
        self.library = library["version"].clone()
    }
}

const VERIFY_TTL: Duration = Duration::from_secs(120);

struct Verified {
    install: String,
    bin: PathBuf,
    stamp: (std::time::SystemTime, u64),
    account: [u8; 32],
    at: Instant,
}

#[derive(Default)]
pub struct Sessions {
    main: Vec<(Scope, Harness)>,
    fast: Option<(Scope, Harness)>,
    // Module chats keep their own warm process, so a step check never evicts it.
    chat: Option<(Scope, Harness)>,
    // Short-lived record of the last verified CLI binary + signed-in account so warm turns
    // skip repeating the ~2.5s login/usage subprocess check. Cleared on setup or any error.
    verified: Option<Verified>,
}
impl Sessions {
    pub fn cached_harness(&mut self, dir: &Path, install: &str) -> Option<Harness> {
        let valid = self
            .verified
            .as_ref()
            .filter(|v| v.install == install && v.at.elapsed() < VERIFY_TTL)?;
        let out = open_verified(dir, install, &valid.bin, valid.stamp, valid.account);
        if out.is_none() {
            self.verified = None;
        }
        out
    }
    pub fn remember_verified(&mut self, install: &str, h: &Harness) {
        if let Some(stamp) = bin_stamp(&h.bin) {
            self.verified = Some(Verified {
                install: install.to_owned(),
                bin: h.bin.clone(),
                stamp,
                account: h.account,
                at: Instant::now(),
            });
        }
    }
    pub fn invalidate_verified(&mut self) {
        self.verified = None;
    }
    pub fn take(&mut self, scope: &Scope, fresh: Harness) -> Harness {
        self.main
            .retain(|(_, h)| h.account == fresh.account && h.bin == fresh.bin);
        if let Some(i) = self.main.iter().position(|(s, _)| s.subject == scope.subject) {
            let (prior, mut h) = self.main.remove(i);
            if prior == *scope && h.process.as_mut().is_some_and(Conversation::idle) {
                return h;
            }
        }
        fresh
    }
    pub fn keep(&mut self, scope: Scope, harness: Harness) {
        if self.main.len() >= 2 {
            self.main.remove(0);
        }
        self.main.push((scope, harness));
    }
    pub fn take_fast(&mut self, scope: &Scope, fresh: Harness) -> Harness {
        if let Some((prior, mut h)) = self.fast.take() {
            if h.account == fresh.account
                && h.bin == fresh.bin
                && prior == *scope
                && h.process.as_mut().is_some_and(Conversation::idle)
            {
                return h;
            }
        }
        fresh
    }
    pub fn keep_fast(&mut self, scope: Scope, harness: Harness) {
        self.fast = Some((scope, harness));
    }
    pub fn take_chat(&mut self, scope: &Scope, fresh: Harness) -> Harness {
        if let Some((prior, mut h)) = self.chat.take() {
            if h.account == fresh.account
                && h.bin == fresh.bin
                && prior == *scope
                && h.process.as_mut().is_some_and(Conversation::idle)
            {
                return h;
            }
        }
        fresh
    }
    pub fn keep_chat(&mut self, scope: Scope, harness: Harness) {
        self.chat = Some((scope, harness));
    }
    pub fn clear(&mut self) {
        self.main.clear();
        self.fast = None;
        self.chat = None;
        self.verified = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reuse_is_bound_to_the_subject_thread_provider_and_materials() {
        let share = json!({"id":"a","thread":"t","install":"local","model":"m","refs":[]});
        let mut prompt = json!({"subject":"Math","library":{"version":"1"},"question":"A"});
        let key = Scope::new(&share, &prompt, json!("folder")).unwrap();
        prompt["question"] = json!("B");
        assert!(key == Scope::new(&share, &prompt, json!("folder")).unwrap());
        for name in ["id", "thread", "install", "model", "refs"] {
            let mut other = share.clone();
            other[name] = json!("other");
            assert!(key != Scope::new(&other, &prompt, json!("folder")).unwrap());
        }
        assert!(key != Scope::new(&share, &prompt, json!("other")).unwrap());
        prompt["library"]["version"] = json!("2");
        assert!(key != Scope::new(&share, &prompt, json!("folder")).unwrap());
    }

    #[test]
    fn fast_checkpoint_lane_never_evicts_main_subject_session() {
        let mut sessions = Sessions::default();
        let make = |id: &str| {
            let share = json!({"id":id,"thread":"t","install":"local","model":"m","refs":[]});
            let prompt = json!({"subject":"Math","library":{"version":"1"},"question":"A"});
            Scope::new(&share, &prompt, json!("folder")).unwrap()
        };
        let dummy = || Harness {
            kind: Kind::Antigravity,
            config: None,
            home: PathBuf::from("/"),
            bin: PathBuf::from("/bin/echo"),
            staged: None,
            process: None,
            account: [1; 32],
            work: TempDir::new().unwrap(),
        };
        sessions.keep(make("a"), dummy());
        sessions.keep(make("b"), dummy());
        sessions.keep_fast(make("a"), dummy());
        assert_eq!(sessions.main.len(), 2);
        assert!(sessions.fast.is_some());
    }

    #[test]
    fn verified_cache_hits_while_binary_is_unchanged_and_clears_on_invalidate() {
        let dir = TempDir::new().unwrap();
        let bin = dir.path().join("agy");
        fs::write(&bin, b"v1").unwrap();
        let mut sessions = Sessions::default();
        let h = Harness {
            kind: Kind::Antigravity,
            config: None,
            home: PathBuf::from("/"),
            bin: bin.canonicalize().unwrap(),
            staged: None,
            process: None,
            account: [7; 32],
            work: TempDir::new().unwrap(),
        };
        sessions.remember_verified("managed", &h);
        let hit = sessions.cached_harness(dir.path(), "managed").unwrap();
        assert_eq!(hit.account, [7; 32]);
        // Changing the binary on disk invalidates the cached readiness immediately.
        fs::write(&bin, b"v2-longer").unwrap();
        assert!(sessions.cached_harness(dir.path(), "managed").is_none());
        // Explicit invalidation also forces a full check.
        let h2 = Harness {
            kind: Kind::Antigravity,
            config: None,
            home: PathBuf::from("/"),
            bin: bin.canonicalize().unwrap(),
            staged: None,
            process: None,
            account: [9; 32],
            work: TempDir::new().unwrap(),
        };
        sessions.remember_verified("managed", &h2);
        sessions.invalidate_verified();
        assert!(sessions.cached_harness(dir.path(), "managed").is_none());
    }
}
