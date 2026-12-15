# Lull

A calm web app that helps people through anxiety and difficult emotions. Tap how you feel, as many feelings as you like, or write or say it. A soft glowing circle then guides your breathing, in quiet colours chosen for those feelings, with a technique suited to them: cyclic sighing for panic, a longer exhale for anxiety, box breathing for anger or overwhelm, 4-7-8 for tension, and even breathing for sadness or restlessness. When several feelings are chosen, the most urgent one decides. When the session ends, Lull asks how you feel now, and carries on with whatever feelings remain.

What someone writes is kept only in their own browser, until they clear its data for this site. The app never sends it anywhere, and text that triggers the support message isn't saved. There are no accounts and no analytics. The app has no server: it's a static site that runs in the browser. If someone uses the microphone, their browser's speech service may process the audio.

If someone writes something that suggests serious distress, no breathing starts. A warm message with helplines appears instead.

**Try it:** https://lull-pi-roan.vercel.app

**Status:** the app works and is live on Vercel. Every push to `main` on GitHub deploys it again automatically.

## Run it on your computer

You need [Node.js](https://nodejs.org) (the LTS version). Then, in a terminal, inside this folder:

```
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173. Press `Ctrl+C` in the terminal to stop.

### Try it on your phone

With your phone on the same Wi-Fi as your computer:

```
npm run dev -- --host
```

Open the `Network:` address it prints on your phone. Windows may ask whether to allow Node through the firewall: choose private networks.

Microphone access needs a secure address, so the mic can't be tested this way. It will work on the deployed site.

## Where to change things

| To change | Edit |
| --- | --- |
| Any word in the interface, including the app name | `src/i18n/strings.ts` (the browser tab title is in `index.html`) |
| The pills, their order, and each feeling's circle and background colours | `src/config/emotions.ts` |
| The words that detect each feeling, and the distress phrases | `src/config/keywords.ts` |
| Helplines, by country | `src/config/helplines.ts` |
| The breathing techniques, their counts, which feeling gets which, and whether their menu shows | `src/config/techniques.ts` |
| Session lengths | `src/breath/rhythm.ts` |
| The opening screen's still circle, including its 10% visibility | `resting` in `src/config/emotions.ts` |
| Spacing, type, glass, fade speed | `src/styles.css` |
| The tone under the breathing | Add a file to `public/sounds/breath/`. See the README in `public/sounds/` |

## How the project is organised

```
src/
  main.ts            connects the screen, the circle and the sound
  i18n/strings.ts    all interface text
  config/emotions.ts feelings and their colours
  config/keywords.ts the words the app listens for
  config/helplines.ts who the support message points to
  detect.ts          reads written words, checking for distress first
  history.ts         keeps past entries in this browser
  ui/shell.ts        the one screen: greeting, feelings, text field, About, support
  ui/speech.ts       turns speech into text
  config/techniques.ts the breathing techniques
  breath/rhythm.ts   plays a technique, breath by breath
  breath/circle.ts   paints the glowing circle
  audio/             the quiet tone
public/sounds/       your own audio file
archive/             retired effects and the old corner image, not part of the app
```
