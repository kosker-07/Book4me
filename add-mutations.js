const fs = require('fs');
const baseline = JSON.parse(fs.readFileSync('tests/ci/ci3-baseline.json', 'utf8'));

const newMutations = [
  {
    id: 'M260',
    what: "Güvenilir cihazın 72 saatlik ömrü yok sayılır: süresi dolmuş cihaz ikinci adımı atlar",
    expect: ['S1-129c an expired device no longer skips the second step'],
    tests: ['tests/server/s1-128-129-2fa-all-trusted-device.integration.test.ts'],
    edits: [
      [
        'server/trusted-device.ts',
        ' AND expires_at>now()",[user.id,hash(parsed.n)]);',
        '",[user.id,hash(parsed.n)]);'
      ]
    ]
  },
  {
    id: 'M261',
    what: "Doğrulanmış cihaz hiç kabul edilmez: çerez doğru olsa da ikinci adım her girişte tekrar istenir",
    expect: ['S1-129b a valid device skips the second step and is audited'],
    tests: ['tests/server/s1-128-129-2fa-all-trusted-device.integration.test.ts'],
    edits: [
      [
        'server/trusted-device.ts',
        '  return row.rowCount===1;',
        '  return false;'
      ]
    ]
  },
  {
    id: 'M264',
    what: "Beş yanlış deneme sınırı kaldırılır: kod yanlış denemelerden sonra da geçerli kalır",
    expect: ['S1-127 the sixth wrong attempt invalidates the code'],
    tests: ['tests/server/email-otp.integration.test.ts'],
    edits: [
      [
        'server/email-otp-routes.ts',
        '  await pool.query(\n    "UPDATE email_otp_challenges SET attempts=attempts+1, used_at=CASE WHEN attempts+1 >= $2 THEN now() ELSE used_at END WHERE id=$1",\n    [c.id, MAX_ATTEMPTS]);',
        '  await pool.query(\n    "UPDATE email_otp_challenges SET attempts=attempts+1 WHERE id=$1",\n    [c.id]);'
      ]
    ]
  },
  {
    id: 'M265',
    what: "Tek kullanımlık koruması kaldırılır: kullanılmış kod ikinci kez de kabul edilir",
    expect: ['S1-127 a 6-digit code is mailed, valid 10 minutes, stored only as a hash and never returned'],
    tests: ['tests/server/email-otp.integration.test.ts'],
    edits: [
      [
        'server/email-otp-routes.ts',
        'const consumed = (await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id", [c.id]))',
        'const consumed = (await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 RETURNING id", [c.id]))'
      ]
    ]
  },
  {
    id: 'M266',
    what: "60 saniyelik yeniden gönderme penceresi kaldırılır: art arda gönderim serbest kalır",
    expect: ['S1-127 resend is limited to once per 60 s and five per hour'],
    tests: ['tests/server/email-otp.integration.test.ts'],
    edits: [
      [
        'server/email-otp-routes.ts',
        '       ON CONFLICT (user_id) DO UPDATE SET last_sent_at = now()\n       WHERE email_otp_send_claims.last_sent_at < now() - interval \'${RESEND_WINDOW_SECONDS} seconds\'',
        '       ON CONFLICT (user_id) DO UPDATE SET last_sent_at = now()'
      ]
    ]
  }
];

for (const m of newMutations) {
  baseline.push(m);
}

fs.writeFileSync('tests/ci/ci3-baseline.json', JSON.stringify(baseline, null, 2) + '\n');
console.log('Done, new count:', baseline.length);