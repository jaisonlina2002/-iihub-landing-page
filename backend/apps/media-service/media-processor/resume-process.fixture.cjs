process.once('message', ({ originalname }) => {
  if (originalname === 'hang') {
    setInterval(() => {}, 1000);
  } else if (originalname === 'oversized') {
    process.stdout.write('x'.repeat(4 * 1024 * 1024));
    process.disconnect();
  } else {
    process.stdout.write(JSON.stringify({
      status: 200,
      kind: 'docx',
      text: JSON.stringify({ keys: Object.keys(process.env).sort() }),
    }));
    process.disconnect();
    process.exitCode = 0;
  }
});
