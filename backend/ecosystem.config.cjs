module.exports = {
  apps: [
    {
      name: "arrestee-form-lsba",
      script: "src/index.js",
      instances: "max",
      exec_mode: "cluster",
      env: {
        PORT: "3001",
        NODE_ENV: "production",
      },
    },
  ],
};
