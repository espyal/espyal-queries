const plugin = require(process.env.PLUGIN === "fast" ? "./fast.js" : "./slow.js");
plugin.run();
