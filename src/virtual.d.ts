declare module 'virtual:sound-manifest' {
  /** Which audio files exist in public/sounds, by element. Built by vite.config.ts. */
  const manifest: Record<string, string[]>;
  export default manifest;
}
