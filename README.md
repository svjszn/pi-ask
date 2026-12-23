# Pi Ask

Give the agent an interactive way to ask for a decision in stock Pi. The package registers the `ask_user` tool. The agent opens the panel when it calls the tool. There is no slash command.

To try it, start an interactive session and ask Pi to “Use ask_user to ask which package manager to use and which test suites to run.”

## Installation

With Pi installed, run the following command.

~~~sh
pi install git:github.com/svjszn/pi-ask
~~~

Restart Pi or run `/reload`. To uninstall, run `pi remove git:github.com/svjszn/pi-ask`.

## Answering

- Use the arrow keys to highlight an option. Enter accepts a single choice and advances. For multiple choices, press Space to toggle each selection, then Enter to advance.
- Type to write your own answer or add details. Each written answer can contain up to 2,000 UTF-8 bytes.
- Tab and Shift+Tab move between questions and Review. You can also click an option or a question tab.
- On Review, use Page Up and Page Down to scroll through long answers. Press Enter to send all answers. Esc cancels the entire request without submitting drafts.

A request can contain one to four questions. Each can offer two to six choices or ask for text only. Submitted answers become tool results in the Pi session and may be sent to the model provider. Keep secrets out of answers. Print and RPC sessions return `unavailable` without collecting answers.

Pi Ask works independently of Pi UI, Pi Modes and Pi Permissions. If you use those controls, Pi Modes 0.2.4 and Pi Permissions 0.1.3 recognize Pi Ask during Plan, Ask and Deny. Answering a question never approves plan execution or other tool calls.

## Development

Use Node.js 22.19.0 or later. Pi loads the TypeScript entry point directly. The tests exercise the compiled output.

~~~sh
npm ci
npm run check
npm test
~~~

To include integration tests, clone and build [pi-modes](https://github.com/svjszn/pi-modes) and [pi-permissions](https://github.com/svjszn/pi-permissions) alongside this repository. Set `PI_PACKAGES_TEST_ROOT` to the absolute path of their parent directory before running `npm test`.
