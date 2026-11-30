import hashlib

target = "4aba1d64c32cc0a45eaa85f264def56e670eeceffd36f5c2d8232f5015b9b343"

# We know the DB has the table with amount_minor and combinable columns and constraints
# The migration file must have created these exactly. Let's try variations.

# First, let's read the current file
with open('/home/kosker/jarvis-d/wt-ai3fix/server/migrations/198_special_offer_amount.sql', 'rb') as f:
    content = f.read()

content_str = content.decode('utf-8')
print("Current file:")
print(repr(content_str[:200]))
print("...")

# The DB migration was applied. Maybe it was a slightly different format.
# Let me look at other similar migrations for pattern
import os

for fname in sorted(os.listdir('/home/kosker/jarvis-d/Book4me/server/migrations/')):
    if fname.startswith('085') or fname.startswith('092') or fname.startswith('139'):
        with open(f'/home/kosker/jarvis-d/Book4me/server/migrations/{fname}', 'rb') as f:
            c = f.read()
        print(f"\n{fname}:")
        print(repr(c[:300]))

