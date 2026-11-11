import zipfile
import xml.etree.ElementTree as ET

with zipfile.ZipFile('cal2save-app/public/templates/CalToSave_V3_Master_Template.xlsx', 'r') as z:
    for name in z.namelist():
        if 'chart' in name and name.endswith('.xml'):
            print(f"=== {name} ===")
            xml = z.read(name)
            root = ET.fromstring(xml)
            for elem in root.iter():
                if elem.tag.endswith('f'): # formula
                    print(f"  Chart formula ({elem.tag}): {elem.text}")
