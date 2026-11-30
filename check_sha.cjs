const { Client } = require('pg');
const client = new Client({connectionString: 'postgres://bed4book:bed4book@localhost:55432/bed4book_test_d'});
client.connect().then(() => {
  return client.query('SELECT checksum FROM schema_migrations WHERE version = 198');
}).then(result => {
  console.log('DB SHA:', result.rows[0]?.checksum);
  return client.end();
}).catch(err => {
  console.error(err);
  client.end();
});
