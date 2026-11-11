import plistlib, json

with open('cal2save-app/public/Cal2Save.shortcut', 'rb') as f:
    pl = plistlib.load(f)

for i, a in enumerate(pl.get('WFWorkflowActions', [])):
    ident = a.get('WFWorkflowActionIdentifier')
    print(f"=== Action {i}: {ident} ===")
    params = a.get('WFWorkflowActionParameters', {})
    for k, v in params.items():
        print(f"  {k}: {repr(v)[:300]}")

print("=== Import Questions ===")
for q in pl.get('WFWorkflowImportQuestions', []):
    print(q)
