---
"create-qcms-app": patch
---

Move the scaffolded admin's form and question sections into the side rail, give every screen one
of two widths, and make the assistant's cards shorter to read.

A form's Form details, Rules, Preview and Versions are rail rows with the form's steps listed
under them on each of those screens, and the question editor's panels are rail rows too. Every
rail carries icons. Screens are 1600px wide, or 640px where the screen is one short form, and the
docked assistant takes the width left over, up to 720px.

The assistant's composer is one box with icon buttons to send and stop, the conversation follows
its newest turn with a button to return to it, and a card stays where it was proposed. A card
shows a question as its label, type and limits and a draft as an outline of its steps and rules,
with no raw definition; what a safe step does sits behind its help disc; three or more questions
published together read as one row; and the chips offered after a plan follow from what it ran.
A card that saves the open form's draft no longer leaves the Form details screen holding the
draft from before it.

Versions shows one Built with column and names who froze a version by email where the publish
history holds it.
