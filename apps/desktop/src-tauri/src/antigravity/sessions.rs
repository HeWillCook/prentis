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

#[derive(Default)]
pub struct Sessions {
    main: Vec<(Scope, Harness)>,
    fast: Option<(Scope, Harness)>,
}
impl Sessions {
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
    pub fn clear(&mut self) {
        self.main.clear();
        self.fast = None;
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
}
