// test/helpers.js
import { expect } from 'chai';

export const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export const shouldEmitEvent = (emitter, eventName, timeout = 1000) => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Event "${eventName}" not emitted within ${timeout}ms`));
    }, timeout);

    emitter.once(eventName, (...args) => {
      clearTimeout(timer);
      resolve(args);
    });
  });
};