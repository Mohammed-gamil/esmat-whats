import React from 'react';
import { createRoot } from 'react-dom/client';
import './globals.css';
import Home from './App';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Home />
  </React.StrictMode>
);
