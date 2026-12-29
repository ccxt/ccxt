import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('harness', {
  platform: process.platform,
  call: (method: string, args?: unknown) => ipcRenderer.invoke('call', method, args),
  panel: (desk: string, method: string, args?: unknown) => ipcRenderer.invoke('panel', desk, method, args),
  vault: () => ipcRenderer.invoke('vault'),
  openData: () => ipcRenderer.invoke('openData'),
  on: (listener: (event: string, payload: unknown) => void) => {
    ipcRenderer.on('event', (_, event, payload) => listener(event, payload));
  },
});
