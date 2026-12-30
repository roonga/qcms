---
"create-qcms-app": patch
---

The admin names choices in rules by their wording, not by internal IDs.

- Try a rule, the rule editor's condition and the rule wizard list a choice question's options by their labels. Rules still store option IDs.
- The condition's question picker shows each question's wording. Questions with the same wording add their step's title, or the step and question numbers where the title does not tell them apart.
- The draft preview marks the form's own text with the form's language, as the builder preview and the respondent page do.
- The rule editor's title names the rule by its sentence, or "New rule" for a rule not saved yet, not by its ID.
- The rule editor's "Then show" list, its selection summary and its warning name questions by wording and steps by title.
- The note about conditions on a group's entries appears once per rule and says what it means.
- Someone with View forms but not Edit forms sees, on Preview, that previewing the draft needs Edit forms, not an error.
