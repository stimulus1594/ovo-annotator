"""The offline edition must include every frontend module dependency."""

import base64
import json
import re
import unittest
from unittest.mock import patch

from .desktop import build


class TestEditorBundle(unittest.TestCase):
    def test_offline_editor_imports_are_self_contained(self):
        # Packaging correctness does not depend on downloading the sample videos.
        with patch.object(build, "MEDIA", {}):
            html = build.portable_html()
        match = re.search(r'<script type="importmap">(.*?)</script>', html)
        self.assertIsNotNone(match)
        imports = json.loads(match.group(1))["imports"]
        self.assertIn("ovo/editor-state.mjs", imports)
        for name, url in imports.items():
            source = base64.b64decode(url.split(",", 1)[1]).decode()
            for dependency in re.findall(r"from\s+['\"](ovo/[^'\"]+)['\"]", source):
                self.assertIn(dependency, imports, f"{name} depends on {dependency}")
