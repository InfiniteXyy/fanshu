import type { Bridge } from '../src/contracts'
import { contextBridge, ipcRenderer } from 'electron'
const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)
contextBridge.exposeInMainWorld('fanke', {
  snapshot: call('library:snapshot'),
  sync: call('library:sync'),
  info: call('library:info'),
  subject: call('library:subject'),
  add: call('library:add'),
  remove: call('library:remove'),
  episodes: call('library:episodes'),
  refreshEpisodes: call('library:refreshEpisodes'),
  fullscreen: call('player:fullscreen'),
  tune: call('player:tune'),
  status: call('player:status'),
  play: call('player:play'),
  close: call('player:close'),
  bounds: call('player:bounds'),
  reload: call('player:reload'),
  openInBrowser: call('player:browser'),
  gamerGoogle: call('session:gamerGoogle'),
  login: call('session:login'),
  clear: call('session:clear'),
  theme: call('window:theme'),
  onPlayer: (fn) => {
    const listener = (_event: Electron.IpcRendererEvent, value: Parameters<typeof fn>[0]) => fn(value)
    ipcRenderer.on('player:event', listener)
    return () => ipcRenderer.removeListener('player:event', listener)
  },
} satisfies Bridge)
