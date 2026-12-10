Adds a **Summarise this chat** button (a scroll icon) to the right side of every workspace header. Press it and a small window opens under it. Press **Summarise** there and Codex reads the chat on screen and writes a short summary in four parts: the goal, what is done, what is still open, and a suggested next step. Use it to decide quickly what else to ask for in a long chat.

Nothing runs until you press **Summarise**. The plugin never refreshes a summary by itself, so it spends no tokens in the background. The summary stays in the window until you summarise again or restart the app. If the chat has gone on since, the window says so; press **Summarise again** to update it.

## How it works

The app reads the chat's messages from its host and sends them to a hidden Codex helper agent. The helper writes the summary and is archived straight away. It opens no tab, raises no notifications, and does not appear in the sidebar. It is told only to read the transcript, not to run commands or read files.

Only your messages and the assistant's replies are sent, plus the assistant's latest task list. Tool calls and reasoning are left out to keep the prompt small. Very long messages keep their start and end. In very long chats, only the latest part (about 40,000 tokens) is sent, and the window says so.

## Codex

By default each chat is summarised by Codex on the chat's own host. To use another host instead, open **Settings → Plugins → Chat summary** on that host and pick one under **Codex runs on**. Use this, for example, to have your laptop summarise the chats of a server that has no Codex.

Chats are only ever sent to the chosen host. If that host is offline or has no Codex, the summary fails with a message and nothing is sent anywhere else. On another host, the helper is placed in one of that host's workspaces.

It picks the fast GPT-6-Luna model when the host offers it, else the host's default Codex model. It also picks the lowest reasoning effort the model offers.

Needs Paseo 0.19 or newer on the daemon and the app.
