#!/usr/bin/env python3
"""
Fix broken JSX in pages where the DashboardLayout strip left orphaned siblings.
The issue: pages had return (<DashboardLayout>...content...</DashboardLayout>)
After stripping, the content had multiple root elements without a fragment wrapper.
Fix: ensure each page's return statement wraps content in a single <div> or <>.
"""
import re
import sys

def fix_file(path: str) -> bool:
    with open(path, 'r') as f:
        content = f.read()
    
    # Find the export default function and its return statement
    # Look for: return (\n  <something>
    # If the return has multiple root JSX elements, wrap in <>...</>
    
    # Strategy: find "return (" and check if the immediate child has siblings
    # We'll look for the pattern where after "return (" there are multiple JSX roots
    
    # Find all return statements in the file
    # Pattern: return (\n    <tag1>...</tag1>\n\n    <tag2>
    # This means multiple root elements - needs fragment wrapper
    
    # Simple approach: find "return (" followed by content, check for adjacent roots
    # The error is "Adjacent JSX elements must be wrapped" or "Unexpected token"
    # Both mean the same thing: multiple roots in return
    
    # Find the main component's return block
    # Look for the last "return (" in the file (the main component return)
    
    lines = content.split('\n')
    
    # Find return statements
    return_indices = []
    for i, line in enumerate(lines):
        stripped = line.strip()
        if stripped == 'return (' or stripped.startswith('return ('):
            return_indices.append(i)
    
    if not return_indices:
        print(f"  No return statement found in {path}")
        return False
    
    # Use the last return statement (main component)
    ret_idx = return_indices[-1]
    ret_line = lines[ret_idx]
    indent = len(ret_line) - len(ret_line.lstrip())
    
    # Find the matching closing paren
    # Count parens from the return line
    depth = 0
    close_idx = -1
    for i in range(ret_idx, len(lines)):
        for ch in lines[i]:
            if ch == '(':
                depth += 1
            elif ch == ')':
                depth -= 1
                if depth == 0:
                    close_idx = i
                    break
        if close_idx >= 0:
            break
    
    if close_idx < 0:
        print(f"  Could not find closing paren in {path}")
        return False
    
    # Extract the content between return ( and )
    inner_lines = lines[ret_idx+1:close_idx]
    
    # Check if the content starts with multiple root elements
    # Find the first non-empty line
    first_content_idx = None
    for i, line in enumerate(inner_lines):
        if line.strip():
            first_content_idx = i
            break
    
    if first_content_idx is None:
        print(f"  Empty return in {path}")
        return False
    
    first_line = inner_lines[first_content_idx].strip()
    
    # Check if first element is a JSX tag
    if not first_line.startswith('<'):
        print(f"  First content is not JSX in {path}: {first_line[:50]}")
        return False
    
    # Find the tag name
    tag_match = re.match(r'<([A-Za-z][A-Za-z0-9.]*)', first_line)
    if not tag_match:
        print(f"  Could not parse tag in {path}: {first_line[:50]}")
        return False
    
    first_tag = tag_match.group(1)
    
    # Check if this tag closes before the end of inner_lines
    # If there's content after the first tag closes, we have multiple roots
    # Simple heuristic: look for a second top-level JSX element
    
    # Count depth of the first element
    depth = 0
    first_tag_end = -1
    in_string = False
    string_char = None
    
    for i, line in enumerate(inner_lines[first_content_idx:], first_content_idx):
        for j, ch in enumerate(line):
            if in_string:
                if ch == string_char and (j == 0 or line[j-1] != '\\'):
                    in_string = False
            elif ch in ('"', "'", '`'):
                in_string = True
                string_char = ch
            elif ch == '<':
                rest = line[j:]
                if re.match(r'<[A-Za-z/]', rest):
                    if rest.startswith('</') or rest.startswith('<' + first_tag) and (len(rest) <= len(first_tag)+1 or not rest[len(first_tag)+1].isalnum()):
                        if rest.startswith('</'):
                            depth -= 1
                        else:
                            depth += 1
                    elif not rest.startswith('<!--'):
                        depth += 1
        if depth == 0 and i > first_content_idx:
            first_tag_end = i
            break
    
    # Check if there's more content after the first tag
    has_siblings = False
    if first_tag_end >= 0:
        for line in inner_lines[first_tag_end+1:]:
            if line.strip() and not line.strip().startswith('//') and not line.strip().startswith('{/*'):
                if line.strip().startswith('<') or line.strip().startswith('{'):
                    has_siblings = True
                    break
    
    if not has_siblings:
        print(f"  No siblings found in {path}, skipping")
        return False
    
    # Wrap the content in a fragment
    base_indent = ' ' * (indent + 2)
    
    # Add <> after return ( and </> before )
    new_lines = lines[:ret_idx+1]
    new_lines.append(base_indent + '<>')
    new_lines.extend(inner_lines)
    new_lines.append(base_indent + '</>')
    new_lines.extend(lines[close_idx:])
    
    new_content = '\n'.join(new_lines)
    
    with open(path, 'w') as f:
        f.write(new_content)
    
    print(f"✓ Fixed {path}")
    return True

# Fix the 6 known broken files
files_to_fix = [
    "/home/ubuntu/esign-system/client/src/pages/ApiKeys.tsx",
    "/home/ubuntu/esign-system/client/src/pages/KeyVault.tsx",
    "/home/ubuntu/esign-system/client/src/pages/PkiCertificates.tsx",
    "/home/ubuntu/esign-system/client/src/pages/InternalCA.tsx",
    "/home/ubuntu/esign-system/client/src/pages/Workflows.tsx",
    "/home/ubuntu/esign-system/client/src/pages/WebhooksPage.tsx",
]

for f in files_to_fix:
    fix_file(f)
