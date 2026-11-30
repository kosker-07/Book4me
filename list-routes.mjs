import express from 'express';

// List all registered routes
const app = express();
app.use((req, res, next) => {
  console.log('Middleware hit:', req.method, req.path);
  next();
});

// Import the app module
import('./server/app').then(({ default: app }) => {
  const routes = [];
  app._router.stack.forEach((layer) => {
    if (layer.route) {
      routes.push({ path: layer.route.path, methods: Object.keys(layer.route.methods) });
    } else if (layer.name === 'router') {
      layer.handle.stack.forEach((handler) => {
        if (handler.route) {
          routes.push({ path: handler.route.path, methods: Object.keys(handler.route.methods) });
        }
      });
    }
  });
  routes.filter(r => r.path.includes('ai')).forEach(r => console.log(r));
});