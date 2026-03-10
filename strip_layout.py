#!/usr/bin/env python3
"""
Strip <DashboardLayout>...</DashboardLayout> wrapper from all page files.
Each page should return only its content — the layout is now applied globally in App.tsx.
"""
import os
import re
import glob

PAGES_DIR = "/home/ubuntu/esign-system/client/src/pages"

# Pages that should NOT be touched (they have no layout or are special)
SKIP_PAGES = {"Home.tsx", "NotFound.tsx", "ComponentShowcase.tsx"}

def strip_dashboard_layout(content: str, filename: str) -> str:
    """Remove DashboardLayout import and wrapper from a page component."""
    
    # 1. Remove the DashboardLayout import line
    content = re.sub(
        r'import\s+(?:default\s+)?DashboardLayout\s+from\s+["\'].*?DashboardLayout["\'];\s*\n',
        '',
        content
    )
    
    # 2. Remove the opening <DashboardLayout> tag (with any props)
    content = re.sub(r'\s*<DashboardLayout[^>]*>\s*\n?', '\n', content)
    
    # 3. Remove the closing </DashboardLayout> tag
    content = re.sub(r'\s*</DashboardLayout>\s*\n?', '\n', content)
    
    # 4. Clean up double blank lines
    content = re.sub(r'\n{3,}', '\n\n', content)
    
    return content

pages = glob.glob(os.path.join(PAGES_DIR, "*.tsx"))
modified = []
skipped = []

for page_path in sorted(pages):
    filename = os.path.basename(page_path)
    if filename in SKIP_PAGES:
        skipped.append(filename)
        continue
    
    with open(page_path, 'r') as f:
        original = f.read()
    
    if 'DashboardLayout' not in original:
        skipped.append(filename)
        continue
    
    modified_content = strip_dashboard_layout(original, filename)
    
    if modified_content != original:
        with open(page_path, 'w') as f:
            f.write(modified_content)
        modified.append(filename)
        print(f"✓ Stripped DashboardLayout from {filename}")
    else:
        skipped.append(filename)
        print(f"  No change needed: {filename}")

print(f"\nModified: {len(modified)} files")
print(f"Skipped:  {len(skipped)} files")
