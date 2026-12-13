const { contextBridge } = require('electron')
contextBridge.exposeInMainWorld('overloadDesktop', { platform: process.platform })
