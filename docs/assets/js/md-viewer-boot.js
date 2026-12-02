import { initViewer } from './md-viewer.js';
const $ = (s) => document.querySelector(s);
initViewer({ panel: $('#md-viewer'), body: $('#md-body'), title: $('#md-title'), raw: $('#md-raw'), download: $('#md-download'), github: $('#md-github'), close: $('#md-close') });
