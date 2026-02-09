const Transport = require('winston-transport');

class SocketTransport extends Transport {
  constructor(opts = {}) {
    super(opts);
    this.io = null;
  }

  setIO(io) {
    this.io = io;
  }

  log(info, callback) {
    setImmediate(() => this.emit('logged', info));

    if (this.io) {
      const { level, message, timestamp, service, ...meta } = info;
      this.io.emit('log', { level, message, timestamp, meta });
    }

    callback();
  }
}

const socketTransport = new SocketTransport();

module.exports = socketTransport;
