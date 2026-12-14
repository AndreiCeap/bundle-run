# Records docs/terminal.mp4 from one live run: vhs docs/demo.tape
# Uses the real API (about 10 calls). Needs a filled-in .env. The bundle holds fake values.
Output docs/terminal.mp4
Set Shell bash
Set Width 1280
Set Height 720
Set FontSize 20
Set Theme "TokyoNight"
Set WindowBar ColorfulRight
Set Padding 20
Set TypingSpeed 20ms

Hide
Type "export PS1='[andrei]> ' && clear" Enter
Type `bundle-run() { node --env-file-if-exists=.env src/cli.ts "$@"; }` Enter
Type `printf 'DATABASE_URL=postgres://app:fake-pw@db.internal/prod\nSTRIPE_KEY=sk_fake_0000000000\nSESSION_SECRET=fake-session\n' > .env.demo && clear` Enter
Show

Type "# THREAT: a postinstall script sweeps your .env, or a backup leaks it." Enter
Type "cut -d= -f1 .env.demo" Enter
Sleep 3s

Type "# DEFENSE: push the file to 1Claw as one env_bundle, then delete it." Enter
Type "bundle-run push .env.demo && rm .env.demo && ls .env.demo" Enter
Wait@60s
Sleep 3s

Type "clear" Enter
Type "# RESULT: the child gets the vars, fetched just in time. Names and lengths only." Enter
Type `bundle-run -- node -e 'for (const k of ["DATABASE_URL","STRIPE_KEY","SESSION_SECRET"]) console.log(k, process.env[k]?.length)'` Enter
Wait@60s
Sleep 2s
Type `echo "parent shell: ${DATABASE_URL:-unset}"` Enter
Sleep 3s

Type "clear" Enter
Type "# THREAT: the agent key is stolen, and the thief asks for prod secrets." Enter
Type "BUNDLE_PATH=prod/db bundle-run -- env" Enter
Wait@60s
Sleep 4s
