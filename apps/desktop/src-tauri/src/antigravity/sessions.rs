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
pub struct Sessions(Vec<(Scope, Harness)>);
impl Sessions {
    pub fn take(&mut self, scope: &Scope, fresh: Harness) -> Harness {
        self.0
            .retain(|(_, h)| h.account == fresh.account && h.bin == fresh.bin);
        if let Some(i) = self.0.iter().position(|(s, _)| s.subject == scope.subject) {
            let (prior, mut h) = self.0.remove(i);
            if prior == *scope && h.process.as_mut().is_some_and(Conversation::idle) {
                return h;
            }
        }
        fresh
    }
    pub fn keep(&mut self, scope: Scope, harness: Harness) {
        if self.0.len() >= 2 {
            self.0.remove(0);
        }
        self.0.push((scope, harness));
    }
    pub fn clear(&mut self) {
        self.0.clear()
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
}
