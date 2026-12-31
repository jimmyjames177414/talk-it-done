# Set up Home Assistant for Talk It Done

About 40 minutes by hand, most of it waiting. You need an administrator login in Home Assistant, and this PC on the home network.

Menu names are from Home Assistant 2026.12. Older versions say "Add-ons" for Apps, "Developer tools" for Tools, and "Home Assistant Cloud" for Home Assistant Link.
**(not checked)** marks what could not be tried without your Home Assistant or your phone. The last section says how the rest was checked.

**Quicker:** do steps 1 and 2, then give Claude a token ("Let Claude do it", below). It can do steps 3 to 7 and 9. Step 8 is on your phone.

## On this PC

`scripts/home-assistant` runs Home Assistant and its broker here, for this PC only, makes its first user, and connects the broker and Talk It Done. Then steps 1 to 6 below fall
away. `scripts/doctor --copy-ha-password` puts the password on the clipboard; the user name is in `~/.config/talk-it-done/home-assistant.json`. Open http://127.0.0.1:8123.
Nothing else on the network can reach it, so there is no phone app. You can type to it at once: [try-it.md](try-it.md). You talk through an Echo Show ([show.md](show.md)), a headset ([headset.md](headset.md)), or:

**An Echo that still runs Alexa.** Everything you say this way, and every spoken answer, passes through Amazon as text.

1. Turn on Amazon's 2-step verification with an authenticator app as the **preferred** method. Then add the **Alexa Devices** integration: email, password, and a code from the
   app. Home Assistant keeps that password as readable text in its own folder, which only your user can open.
2. Under Alexa Devices, disable the **Voice event** entity of every Echo and TV except the one you will speak to.
3. Say "Computer, create a list called desk". Reload the Alexa Devices integration.
4. On the **Talk It Done** dashboard choose that Echo's **Speak** entity as the speaker, and the desk list as the list. Switch Voice on.

Then: "Computer, add what are you working on to my desk list".

## 1. See which Home Assistant you have (1 minute)

1. Open **Settings**, scroll to the bottom, open **About**.
2. Read **Installation method**:

| It says | What it is | Follow |
|---|---|---|
| Home Assistant OS | Its own box or virtual machine. It has Apps | the **OS** steps |
| Home Assistant Container | Docker on a computer you look after. No Apps | the **Container** steps |
| Home Assistant Supervised | Not supported since 2025.12, but it still runs and has Apps | the **OS** steps |
| Home Assistant Core | A plain Python install. Not supported since 2025.12, but it still runs. No Apps | the **Container** steps, with the notes for Core |

An **Apps** entry in Settings proves nothing: it is there on every type.

3. On the same page, read the version beside **Core**. Talk It Done needs **2025.10 or later**. With an Echo that still runs Alexa it is 2026.8 or later.
4. See what is there already:
   - **Broker:** Settings > Devices & services. An **MQTT** card means Home Assistant has a broker.
   - **Speech:** Settings > Voice assistants, open an assistant. **Speech-to-text** shows an engine, or None.
5. Settings > System > Network: write down the **IP address**. Give it a fixed address in your router. Use the number, not `homeassistant.local`: names that end in `.local` often fail from WSL.

## 2. Make a backup (3 minutes)

1. Settings > System > Backups > **Backup now** > **Manual backup**. Keep the Home Assistant settings and all apps in it. Leave out media.
2. If it asks you to set up backups first, download the **emergency kit** and keep it outside Home Assistant. Without that key the backup cannot be opened.

## 3. The broker (5 to 10 minutes)

On the PC, first:

```bash
cd ~/talk-it-done                # wherever you put this repo
scripts/install                  # makes the secret and the broker password
scripts/doctor --copy-password   # puts the password on the clipboard
```

### OS

1. Settings > Apps. If **Mosquitto broker** is not there: **Install app** > Mosquitto broker > **Install**.
2. Open it, **Configuration** tab, **Logins**. Add one, and keep any that are there:

   ```yaml
   - username: talkitdone
     password: <paste>
   ```

   The names `homeassistant` and `addons` belong to the app. Do not use them.
3. **Save**, then **Start**, or **Restart** if it was running. A restart drops your other MQTT devices for a few seconds.
4. Settings > Devices & services. If MQTT shows under **Discovered**, select **Add**, then submit. If there is an MQTT card already, do nothing.

### Container

If you already run Mosquitto, only add the login to its password file (`mosquitto_passwd <file> talkitdone`) and restart it. Otherwise, on the computer that runs Home Assistant, with `mosquitto.acl` copied there from this repo's `ha/` folder:

```bash
mkdir -p ~/mosquitto/config ~/mosquitto/data
install -m 600 mosquitto.acl ~/mosquitto/data/acl      # before the next commands: they take the folder over
cat > ~/mosquitto/config/mosquitto.conf <<'E'
listener 1883
allow_anonymous false
password_file /mosquitto/data/passwords
acl_file /mosquitto/data/acl
persistence true
persistence_location /mosquitto/data/
E
M="-v $HOME/mosquitto/config:/mosquitto/config -v $HOME/mosquitto/data:/mosquitto/data"
docker run --rm -it $M eclipse-mosquitto:2 mosquitto_passwd -c /mosquitto/data/passwords talkitdone       # paste the password
docker run --rm -it $M eclipse-mosquitto:2 mosquitto_passwd /mosquitto/data/passwords homeassistant     # make up another one
docker run -d --name mosquitto --restart unless-stopped -p 1883:1883 $M eclipse-mosquitto:2
```

Then Settings > Devices & services > **Add integration** > MQTT. Broker: the IP address from step 1. Port 1883. Username `homeassistant` and its password.

Core: the same, or the `mosquitto` package of your Linux.

### Both: tell the PC

```bash
scripts/install --broker mqtt://<IP address>:1883
scripts/doctor
```

The messages are signed, so nothing else on the broker can fake one. They are **not encrypted**: someone who can record traffic inside your home network can read them, and the broker password.

## 4. Copy Talk It Done in, and restart once (5 to 10 minutes)

The folder `ha/custom_components/talk_it_done` has to end up in `custom_components` inside Home Assistant's config folder. It is copied by hand.

### OS, over SSH: one official app, and you can remove it afterwards

1. On the PC, make a key for this only, and copy its public half:

   ```bash
   ssh-keygen -t ed25519 -N '' -C talk-it-done -f ~/.config/talk-it-done/ha-ssh
   clip.exe < ~/.config/talk-it-done/ha-ssh.pub
   ```
2. Settings > Apps > **Install app** > **Terminal & SSH** > **Install** (skip this if you have it).
3. **Configuration** tab: add the key under **Authorized keys**. Under **Network**, select **Show disabled ports**, enter `22` for the SSH port, save, and start the app. If a password is set there, keys do not work: the app takes one or the other.
4. On the PC:

   ```bash
   tar -C ~/talk-it-done/ha/custom_components --exclude=__pycache__ -cz talk_it_done |
     ssh -i ~/.config/talk-it-done/ha-ssh root@<IP address> 'mkdir -p /config/custom_components && tar -xz -C /config/custom_components'
   ```
5. Clear the port again and restart the app, or uninstall it.

**Without SSH:** install the official **Samba share** app, set a username and password, start it, and open `\\<IP address>\config` in Windows Explorer. Make a folder `custom_components` if there is none, and copy `talk_it_done` into it from `\\wsl.localhost\<your distribution>\home\<you>\talk-it-done\ha\custom_components`. 

### Container

Find the config folder, on the computer that runs Docker (change `homeassistant` if your container has another name):

```bash
docker inspect -f '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Source}}{{end}}{{end}}' homeassistant
```

Copy `talk_it_done` into `custom_components` in there, with `scp -r` or the command above without `-i`.

Core: the config folder is `~/.homeassistant` of the user that runs it, unless it was started with `-c`.

### All types: restart

Settings > System > the **power icon** at the top right > **Restart Home Assistant**. It takes a minute or two. The log then warns about a custom integration that Home Assistant has not tested. That is normal.

## 5. Add Talk It Done (1 minute)

1. On the PC: `scripts/doctor --copy-secret`.
2. Settings > Devices & services > **Add integration** > **Talk It Done**. Paste, submit.
   - Not in the list? The restart did not happen, or the folder is one level too deep. Reload the browser page too.
   - "Not a Talk It Done secret"? The clipboard held something else. Copy it again.
   - It says it keeps trying because MQTT is not set up? Finish step 3. Then it connects by itself, or at once with the three dots > **Reload**.
3. `scripts/doctor` should now say that Home Assistant is heard.

For a new secret later: Talk It Done > the three dots > **Reconfigure**.

## 6. The dashboard (2 minutes)

1. On the PC: `clip.exe < ~/talk-it-done/ha/dashboard.yaml`
2. Settings > Dashboards > **Add dashboard** > **New dashboard from scratch**. Title: Talk It Done. Turn on **Admin-only** if others in the house have logins: the page shows your requests and Claude's answers. Create.
3. Open it from the sidebar. Select the pencil, then the three dots > **Raw configuration editor**. Select everything, paste, **Save**, close it, **Done**.

- "Entity not found" on every card: Talk It Done is not running. On one card: that entity has another ID here, because of Settings > System > **Entity ID format** or an older entity with the same name. Rename it to the ID in the file.
- The session picker only works while voice is on. The page says so.
- **A Talk button (optional, after step 7):** pencil > add a card > **Button**. Tap action: **Assist**. Assistant: Talk It Done. Turn on **Start listening**. It opens the right assistant every time.

## 7. The assistant (2 minutes)

1. Settings > Voice assistants > **Add assistant**. Name: Talk It Done. Language: English.
2. **Conversation agent:** Talk It Done.
3. **Prefer handling commands locally: turn it off.** Home Assistant turns it on by itself as soon as you pick Talk It Done.
4. **Speech-to-text** and **Text-to-speech**: see the tables below. None is fine for an iPhone.
5. **Create**. Do not make it the preferred assistant, unless you never use Assist for the house.

**Why off.** When it is on, Home Assistant's own agent hears every sentence first and keeps what it understands. Tried with the same sentences:

| You say | Off | On |
|---|---|---|
| "What sessions are running?", "Stop the current task", "Investigate the failing tests" | the PC | the PC |
| "Never mind", "Hello", "What time is it", "Set a timer for five minutes" | the PC | Home Assistant keeps it |
| "Turn off Talk It Done voice" | the PC | Home Assistant switches it |

Your prompts are free text, so one day a sentence about a page's lights would switch the lights in the house. One thing the switch does not change: if you have an automation with a **Sentence** trigger, that sentence always goes to the automation first.

**Speech-to-text**

| Choice | Works on | Your voice goes to | Note |
|---|---|---|---|
| iPhone, on the device | iPhone only, iOS 17 or later | nowhere | Nothing to install in Home Assistant. Start here if you have an iPhone |
| Home Assistant Link | any type | Home Assistant's cloud | Paid. Fast on any hardware |
| Whisper app | OS | nowhere | About 8 seconds a sentence on a Raspberry Pi 4, under a second on an Intel NUC, says Home Assistant |
| Whisper in Docker, with the Wyoming integration | Container | nowhere | The same speeds |
| Speech-to-Phrase app | OS | nowhere | **Do not use it here.** It only knows house commands, not free sentences |

**Text-to-speech**

| Choice | The answer's text goes to |
|---|---|
| iPhone, on the device | nowhere |
| Piper app, or Piper in Docker | nowhere |
| Home Assistant Link | Home Assistant's cloud |
| Google Translate (a new Home Assistant sets this one up by itself) | **Google** |

To keep what you say at home, take the "nowhere" rows.

## 8. Your phone

The phone has to be on the home Wi-Fi, and the Home Assistant app needs the microphone permission. A browser gives a page the microphone only over HTTPS, so use the app. Turn **Voice control** on first: it is off after every restart.

This section comes from the documentation and source code of both apps **(not checked on a phone)**.

**iPhone**

1. In the Home Assistant app, open Assist, then the **gear**. Under **More**, turn on **On-device STT** and **On-device TTS**. The same settings are under Settings > Companion app > CarPlay > Assist Settings.
2. The assistant menu in Assist lets you pick **Talk It Done**, but the next time it opens on the preferred one again. To always get Talk It Done: **Shortcuts** app > New > search "Home Assistant" > **Assist in app** > choose the Talk It Done pipeline > Done.
3. Put it on the Action button (iPhone Settings > Action Button > Controls > Home Assistant > Assist > Talk It Done), on the lock screen, or on back tap.

**Android**

1. In the Home Assistant app: three dots > **Assist**. Pick **Talk It Done** in the menu at the top. The app remembers the last one you used.
2. For a button: long-press the home screen > Widgets > Home Assistant > drag **Assist** out, choose Talk It Done, turn on **Start listening**.
3. Talking needs a speech-to-text engine in the assistant (step 7). Without one, Assist is text only. The microphone on the phone's keyboard still works then.

**Does the phone speak the answer?** Yes, if you spoke the question. If you typed it, you only see the answer.
- iPhone: with On-device TTS, or with a text-to-speech engine in the assistant, and "Mute voice responses" off.
- Android: only with a text-to-speech engine in the assistant.

Claude often needs longer than a phone waits. After 50 seconds you hear that it is still working, and the answer comes later on the spare speaker. With no spare speaker it lands in Home Assistant's **Notifications**. If your phone is in the **Speaker** list on the dashboard (`notify.` and its name), choosing it sends the answer there as a notification.

## 9. Stop other assistants from switching Talk It Done on (1 minute)

Home Assistant shows new switches to its own voice assistant. So anyone at any voice device in the house can say "turn on Talk It Done voice", and it works: tried.

Settings > Voice assistants > **Expose** tab. Remove the three Talk It Done switches: Voice, Quiet hours, Announce every session.

## The access list: a second lock, and usually not worth it

`ha/mosquitto.acl` limits the `talkitdone` login to Talk It Done's own topics. It protects your other MQTT devices if this PC's password leaks. It does not protect Claude: the signature does that already.

| You have | Do this |
|---|---|
| A new Mosquitto from step 3, Container | Nothing. The list is in use |
| The Mosquitto **app** (OS) | **Skip it.** App 7.1.3, the newest in December 2026, reads the list and then ignores it |
| Your own Mosquitto with other devices | Only if you list every login first |

**Why skip it on OS.** Tried with the app's own program: with the list in place, every login could still read and write everything. It is a known fault since version 7 ([issue 5](https://github.com/home-assistant/app-mosquitto/issues/5)), and a fix is waiting ([pull request 6](https://github.com/home-assistant/app-mosquitto/pull/6)). If you add a list now, nothing happens today, and the update that brings the fix switches it on without asking.

**The danger.** Once a list works, a login that is not on it can still connect, but everything it sends or should receive is dropped, without an error on the device. On the app that includes:
- `addons`, the login that other apps such as Zigbee2MQTT are given. It is **not in our file**
- every Home Assistant user name that a device logs in with

**When the fix is out**, on OS: add this to the list, plus a block like it for each other login:

```text
user addons
topic readwrite #
```

Save the list as `/share/mosquitto/accesscontrollist`. Save a second file `/share/mosquitto/acl.conf` with the one line `acl_file /share/mosquitto/accesscontrollist`. In the app's Configuration turn on **customize: active** (folder `mosquitto`) and restart the app. Then check every MQTT device. To undo it, turn `active` off and restart.

## Let Claude do it: a token in a file

1. In Home Assistant, select your name at the bottom left > **Security** > **Long-lived access tokens** > **Create token**. Name it Claude setup. Copy it. It is shown once.
2. In a WSL terminal, not in a Claude chat. Nothing shows while you paste:

   ```bash
   ( umask 077; read -rsp 'Paste the token, then Enter: ' t; printf %s "$t" > ~/.config/talk-it-done/ha-token )
   ```
3. Tell Claude the IP address.

The token can do everything you can, for 10 years. **Delete it on the same page when the setup is done**, and delete the file.

| Step | Can Claude do it with the token? | Tried? |
|---|---|---|
| 1. Type, version, broker, speech | Yes: `system_health/info`, `config_entries/get`, `assist_pipeline/pipeline/list` | Yes |
| 2. Backup | Yes: `backup/generate`. Made this way it has no encryption, unless a password is sent along | Yes |
| 3. Install and set up the Mosquitto app (OS) | Yes: `supervisor/api`, which passes `/store/addons/core_mosquitto/install`, `/addons/core_mosquitto/options` and `/start` on | No: needs a real OS install |
| 3. Mosquitto beside a Container | No. Needs a login on that computer | - |
| 3. Connect the MQTT integration | Yes: a config flow | Yes, with a broker address. Not the app's "Discovered" card |
| 4. Copy the files | **No API for this.** OS: Claude can set up the SSH app through `supervisor/api` with its own key, then copy. Container: needs a login on that computer | Only the copying itself, on this PC |
| 4. Restart | Yes: the action `homeassistant.restart` | Half: it shut down as told. On OS and Container the system around it starts it again |
| 5. Add Talk It Done | Yes: a config flow | Yes |
| 6. Dashboard | Yes: `lovelace/dashboards/create`, `lovelace/config/save` | Yes |
| 7. Assistant | Yes: `assist_pipeline/pipeline/create` | Yes |
| 9. Hide the switches from other assistants | Yes: `homeassistant/expose_entity` | Yes |

**Only you can:** make the token, subscribe to Home Assistant Link, set up the phone, change the router, and say yes before anything restarts.

## Take it out again

In this order. Steps 1 to 5 were tried, and Home Assistant's log had no complaint after the restart.

1. Settings > Voice assistants: delete the Talk It Done assistant. If it is the preferred one, make another one preferred first.
2. Settings > Dashboards: delete the dashboard.
3. Settings > Devices & services > Talk It Done > the three dots > **Delete**. This also switches voice off.
4. Delete the folder `custom_components/talk_it_done`, the way you copied it in.
5. Restart Home Assistant.
6. Remove the `talkitdone` login from Mosquitto, and restart it. If nothing else uses MQTT, remove the MQTT card and the app too.
7. If you added the access list: turn `customize: active` off, restart the app, delete both files.
8. Remove the Terminal & SSH or Samba app if you added it, the token, and any phone shortcut.
9. On the PC: `scripts/uninstall`, and `--purge` to delete the secret too. Delete `~/.config/talk-it-done/ha-ssh`, `ha-ssh.pub` and `ha-token`.

One small message, `talkitdone/online`, stays stored on the broker. It is harmless.

If something is badly wrong, restore the backup from step 2: Settings > System > Backups. That also undoes everything else you changed since then.

## How this was checked, December 2026

- **Tried** on a throwaway Home Assistant 2026.12.4 on this PC (type: Core), with a throwaway Mosquitto and a pretend PC: steps 5, 6, 7 and 9, the token, the backup, adding Talk It Done before MQTT, and taking it all out. Most of it went through the API. The dashboard was made and pasted in through the browser, at phone and desktop width.
- **Tried** with the program inside the official Mosquitto app 7.1.3: the access list. The same program without the app's login plugin does obey the list, so the test can tell the difference.
- **Tried** with that program too: the Container `mosquitto.conf` above. Docker itself is not on this PC, so the `docker` commands were not run.
- **Read, not tried:** Home Assistant's source for the oldest version that works (2025.10), the documentation for the menus on Home Assistant OS, both phone apps' documentation and source, and the Supervisor's API.
- **Not known:** anything about your own Home Assistant, whether this PC can reach it while a VPN is on, and how fast speech is on its hardware.
