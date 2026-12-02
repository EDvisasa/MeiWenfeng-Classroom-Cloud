import os
import sys
from dotenv import load_dotenv

# 加载环境变量
load_dotenv('.env')

# 确保能引入 backend 模块
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from backend.services.memory_decay import process_memory_decay


def clean_database():
    raise RuntimeError(
        "【安全拦截】严禁在测试中直连并清空生产数据库 backend/classroom.db！"
        "用户重要记忆必须受到绝对物理保护。"
    )

def inject_and_test():
    raise RuntimeError(
        "【安全拦截】严禁在测试中直连并污染生产数据库 backend/classroom.db！"
        "如需测试，请通过 pytest 与 conftest.py 提供的临时数据库执行。"
    )

if __name__ == '__main__':
    print("本测试脚本已受【数据库变异拦截规则】物理保护，严禁直连生产数据库执行。")

