'use strict';
/* 0.20: main-process side of the "text" wishlist tools.
   handlers: tool name -> async (args, context, editor) => data  (context.folders = allowed folders; editor(name, args) runs a renderer command)
   ipc: method -> async (...args) => value, reached from the page as native.wish('text', method, ...args) */
module.exports = deps => ({ handlers: {}, ipc: {} });
