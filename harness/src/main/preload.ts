import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('harness', {
  platform: process.platform,
  call: (method: string, args?: unknown) => ipcRenderer.invoke('call', method, args),
  panel: (desk: string, method: string, args?: unknown) => ipcRenderer.invoke('panel', desk, method, args),
  vault: () => ipcRenderer.invoke('vault'),
  update: (action?: string, value?: unknown) => ipcRenderer.invoke('update', action, value),
  picture: (area: unknown) => ipcRenderer.invoke('picture', area),
  openData: (what?: string) => ipcRenderer.invoke('openData', what),
  on: (listener: (event: string, payload: unknown) => void) => {
    ipcRenderer.on('event', (_, event, payload) => listener(event, payload));
  },
});
