import os
import sys

root = os.path.join(os.getcwd(), "graphify-out")
with open(os.path.join(root, ".graphify_python"), "w", encoding="utf-8") as fh:
    fh.write(sys.executable)
with open(os.path.join(root, ".graphify_root"), "w", encoding="utf-8") as fh:
    fh.write(os.getcwd())
print("written")
print(sys.executable)