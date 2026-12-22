<p align="center"><img src="docs/banner.svg" width="100%" alt="Path Refresh: finds newly installed programs without restarting Claude"></p>

# path-refresh

A [Claude Code](https://claude.com/claude-code) mod for Windows. Programs you install while Claude is running are found without restarting Claude.

![path-refresh adding the GitHub CLI folder to the session's PATH](docs/screenshot.png)

*Real session. Claude Code was started from a window whose PATH lacked the GitHub CLI folder, as a terminal opened before installing gh would. path-refresh added the folder from the registry at session start, and `gh --version` ran.*

Windows gives each program a copy of PATH when it starts. If you install something with winget, an MSI or `npm -g` while Claude is running, the new folder goes into the registry but not into Claude's copy. Every later `Bash` and `PowerShell` call then fails with `command not found` until you restart Claude. In the desktop app, that means restarting the whole app.

## Requirements

- Windows, with Claude Code with mod support (built and tested on 2.1.346)
- Nothing else: it reads the registry through Windows PowerShell 5.1, which ships with Windows

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install path-refresh --marketplace anvesh-pixel/claude-path-refresh
```

Answer `y` to add the marketplace, then choose a scope (user installs it for every session).

From a shell:

```bash
claude plugin install path-refresh --marketplace anvesh-pixel/claude-path-refresh
```

In the desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `anvesh-pixel/claude-path-refresh`, then **Add plugin**.

## What it does

- **At session start** it reads PATH as a new terminal would get it: Machine, then User, from the registry. Any folder the session's PATH lacks is added at the end, and a toast names it.
- **After an install command** it reads it again: `winget`, `choco` and `scoop` install or upgrade, `npm i -g`, `pnpm add -g`, `yarn global`, `pip install`, `pipx`, `uv tool install`, `cargo install`, `go install`, `dotnet tool install`, `rustup`, `msiexec` and `.msi` files, `setup.exe`, `nvm`, `fnm` and `volta`, `setx`, `SetEnvironmentVariable`.
- **After a failed call that says a program was not found** (`command not found`, `is not recognized as…`, `CommandNotFoundException`) it does the same, and tells Claude to run the command again.
- When folders were added, it draws `path-refresh: PATH now includes …\Program Files\GitHub CLI` under the tool call, and tells Claude which folders are new.
- `/path-refresh` does it on demand.

It only adds folders. It never removes or reorders anything, so a PATH you changed for this session keeps its order.

## Limits

- Windows only. On macOS and Linux it does nothing.
- Only PATH is refreshed. Other variables an installer sets, such as `JAVA_HOME`, are not.
- An install made outside Claude is picked up at the next session start, after a "not found" error, or with `/path-refresh`.

## Develop

```bash
git clone https://github.com/anvesh-pixel/claude-path-refresh
cd claude-path-refresh
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

## License

MIT

---

Made by [Anveshh](https://github.com/anvesh-pixel). See my other little helpers there.
