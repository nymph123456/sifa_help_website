#!/usr/bin/env python3
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.font_manager as fm
import numpy as np

# 字体文件路径
font_path = "/home/dis/test/sifa/SourceHanSansSC-Regular.otf"
font_prop = fm.FontProperties(fname=font_path)

# 读取Excel文件
df = pd.read_excel('/home/dis/test/sifa/司法训练数据.xlsx')

# 获取类别数据
category_data = df['行政复议纠纷类型'].value_counts()
top_categories = category_data.head(10)

# 创建图形
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(20, 10))
fig.suptitle('行政复议纠纷类型分析', fontsize=20, fontweight='bold', y=0.95, fontproperties=font_prop)

# 饼状图
colors = plt.cm.Set3(np.linspace(0, 1, len(top_categories)))
wedges, texts = ax1.pie(
    top_categories.values,
    colors=colors,
    startangle=90,
    wedgeprops={'linewidth': 1, 'edgecolor': 'white'}
)
ax1.set_title('纠纷类型分布（前10类）', fontsize=14, fontweight='bold', pad=20, fontproperties=font_prop)

# 智能避让算法：占比小的拉到外部显示
small_threshold = 5  # 占比小于5%拉到外部

# 用于左右两侧的 y 排布
left_y_positions = []
right_y_positions = []

for wedge, label, value in zip(wedges, top_categories.index, top_categories.values):
    percentage = value / top_categories.sum() * 100
    ang = (wedge.theta2 + wedge.theta1) / 2
    x = np.cos(np.deg2rad(ang))
    y = np.sin(np.deg2rad(ang))

    if percentage < small_threshold:
        # 决定文本在左边还是右边
        x_dir = 1 if x >= 0 else -1
        # 先计算初始 y 位置
        y_text = y * 1.2
        # 选择左右列表
        y_list = right_y_positions if x_dir == 1 else left_y_positions
        # 智能避让：检查是否与已有标签太近
        delta = 0.05
        while any(abs(y_text - yy) < delta for yy in y_list):
            y_text += delta if y_text >= 0 else -delta
        # 保存 y 位置
        y_list.append(y_text)

        # 注释线长度短一些
        line_length = 0.2
        ax1.annotate(
            f"{label} ({value})",
            xy=(x*0.7, y*0.7),
            xytext=(x_dir*(0.7+line_length), y_text),
            arrowprops=dict(arrowstyle='-', color='black', lw=1),
            horizontalalignment='left' if x_dir == 1 else 'right',
            verticalalignment='center',
            fontsize=10,
            fontproperties=font_prop
        )
    else:
        # 占比较大，直接在内部显示
        ax1.text(
            x*0.6, y*0.6,
            f"{label}\n{percentage:.1f}%",
            ha='center',
            va='center',
            fontsize=10,
            fontproperties=font_prop
        )

# 柱状图
bars = ax2.bar(range(len(top_categories)), top_categories.values, color=colors)
ax2.set_xlabel('纠纷类型', fontsize=12, fontweight='bold', fontproperties=font_prop)
ax2.set_ylabel('案例数量', fontsize=12, fontweight='bold', fontproperties=font_prop)
ax2.set_title('各类纠纷案例数量统计', fontsize=14, fontweight='bold', pad=20, fontproperties=font_prop)
ax2.set_xticks(range(len(top_categories)))
ax2.set_xticklabels(top_categories.index, rotation=45, ha='right', fontsize=10, fontproperties=font_prop)
ax2.tick_params(axis='x', pad=10)

# 在柱状图上添加数值标签
for bar, value in zip(bars, top_categories.values):
    ax2.text(
        bar.get_x() + bar.get_width()/2,
        bar.get_height() + max(top_categories.values)*0.03,
        str(value),
        ha='center',
        va='bottom',
        fontsize=9,
        fontproperties=font_prop
    )

# 添加网格线
ax2.grid(axis='y', alpha=0.3, linestyle='--')
ax2.set_axisbelow(True)

# 调整布局
plt.tight_layout()

# 保存图片
plt.savefig('/home/dis/test/sifa/行政复议纠纷类型分析.png',
            dpi=300,
            bbox_inches='tight',
            facecolor='white',
            edgecolor='none')

# 打印统计信息
print("✅ 饼状图生成完成!")
print(f"📊 图片已保存为: /home/dis/test/sifa/行政复议纠纷类型分析.png")
print(f"📈 总案例数: {category_data.sum()}")
print(f"📋 纠纷类型数: {len(category_data)}")
print("\n📊 前10类纠纷统计:")
for i, (category, count) in enumerate(top_categories.items(), 1):
    percentage = (count / category_data.sum()) * 100
    print(f"{i:2d}. {category}: {count} 例 ({percentage:.1f}%)")
