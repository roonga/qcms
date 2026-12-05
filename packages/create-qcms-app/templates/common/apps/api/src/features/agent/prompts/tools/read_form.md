Read one form: its slug and title, whether it has a draft, its latest published version,
which version is live in the current environment, its steps with their question counts,
its rule ids, the question versions its draft pins unpublished, whether its workspace holds
an appearance lock (`appearanceLocked`), and the COMPLETE working draft under `definition`.
Start any form.saveDraft from that definition: a draft save
replaces the draft wholesale, so anything you leave out is dropped.
