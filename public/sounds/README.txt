HOW TO ADD YOUR OWN SOUND
=========================

The app plays one quiet tone under the breathing.

To replace it, put an audio file in:

    public/sounds/breath/

Its name must start with "ambient", for example: ambient-pad.mp3
It should loop smoothly. mp3 or m4a work in every browser.

With no file there, the app uses a tone generated in code, so nothing breaks.

After adding a file, restart "npm run dev". A new build picks it up by itself.
