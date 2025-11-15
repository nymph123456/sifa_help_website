#!/usr/bin/env python3
import pandas as pd
import json

# 读取Excel文件
try:
    df = pd.read_excel('/home/dis/test/sifa/司法训练数据.xlsx')
    print("✅ Excel文件读取成功!")
    print(f"📊 数据形状: {df.shape}")
    print(f"📋 列名: {list(df.columns)}")
    print("\n🔍 前5行数据:")
    print(df.head())
    
    # 检查是否有类别相关的列
    category_columns = [col for col in df.columns if '类别' in col or '分类' in col or 'type' in col.lower() or 'category' in col.lower()]
    
    if category_columns:
        print(f"\n🎯 找到的类别列: {category_columns}")
        for col in category_columns:
            print(f"\n📊 {col} 的值分布:")
            print(df[col].value_counts())
    else:
        print("\n🔍 未找到明显的类别列，显示所有列的统计:")
        for col in df.columns:
            if df[col].dtype == 'object':  # 文本列
                unique_vals = df[col].unique()
                if len(unique_vals) < 20:  # 唯一值较少的列可能是类别
                    print(f"\n{col} (可能是类别列):")
                    print(df[col].value_counts())
    
    # 保存数据概览到JSON文件
    overview = {
        'shape': df.shape,
        'columns': list(df.columns),
        'dtypes': df.dtypes.to_dict(),
        'category_columns': category_columns
    }
    
    # 如果有类别数据，保存统计信息
    if category_columns:
        category_stats = {}
        for col in category_columns:
            category_stats[col] = df[col].value_counts().to_dict()
        overview['category_stats'] = category_stats
    
    with open('/home/dis/test/sifa/data_overview.json', 'w', encoding='utf-8') as f:
        json.dump(overview, f, ensure_ascii=False, indent=2)
    
    print("\n✅ 数据概览已保存到 data_overview.json")
    
except Exception as e:
    print(f"❌ 读取Excel文件失败: {e}")
    # 尝试不同的读取方式
    try:
        print("尝试使用openpyxl引擎...")
        df = pd.read_excel('/home/dis/test/sifa/司法训练数据.xlsx', engine='openpyxl')
        print("✅ 使用openpyxl引擎读取成功!")
        print(f"📊 数据形状: {df.shape}")
        print(f"📋 列名: {list(df.columns)}")
    except Exception as e2:
        print(f"❌ openpyxl引擎也失败: {e2}")
        print("文件可能损坏或格式不支持")