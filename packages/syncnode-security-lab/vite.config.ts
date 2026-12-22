import {defineConfig} from 'vite';
export default defineConfig({base:'/security-lab/',server:{host:'127.0.0.1',port:8770,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:8771',changeOrigin:true}}},build:{outDir:'dist'}});
