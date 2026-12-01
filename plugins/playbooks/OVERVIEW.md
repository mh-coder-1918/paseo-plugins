Playbooks turns a YAML file into a step-by-step view you can read, edit and run from the Files tab. A playbook lists what a repeatable job needs, its steps in order, what each step depends on, how you know a step is done, and the rules that hold throughout.

Open a `.yaml` or `.yml` file and choose Playbook in Paseo's Open with picker. A file is treated as a playbook when its root has `playbook: 1`; any other YAML file opens in a plain YAML editor, and Open with switches back to the built-in viewer.

The panel has three views:

- Playbook shows the steps as numbered cards with their kind (agent, skill, script, manual, check), the command or skill they run, the detail, the done-when check and the steps they need. Problems such as a missing title, a duplicate step id or a `needs` that points nowhere are listed above the steps.
- Edit is a form for the same fields. You can add, delete and reorder steps and inputs, and renaming a step id updates every `needs` that refers to it. Edits go through the YAML document, so comments and fields the form does not show stay as they were.
- YAML is the raw file.

Saving writes the file in place. If the file changed on disk while you were editing, the panel asks whether to load the disk copy or keep yours.

Run starts a new Claude agent in the current workspace with a prompt that points it at the file and asks it to follow the steps, inputs and guardrails. Copy prompt puts the same prompt on the clipboard for an agent you already have open. The plugin has no server code and makes no network calls of its own.

Format, version 1:

```yaml
playbook: 1
title: Required
summary: One line
when: When to reach for it
inputs:
  - name: target
    description: What the run needs from you
steps:
  - id: first        # unique, referenced by needs
    title: Required
    kind: agent      # agent | skill | script | manual | check
    run: a skill name or a command
    detail: What to do; multi-line text is fine
    done_when: How you know it is finished
    needs: [other-step-id]
guardrails:
  - Something that must never happen during a run
outputs:
  - What exists when the run is over
```

`examples/ship-plugin-change.yaml` is a complete one. Needs Paseo 0.16 or newer on the daemon and the app.
