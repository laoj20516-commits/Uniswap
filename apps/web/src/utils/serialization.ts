/**
 * serialization.ts
 * 用于处理BigInt类型的序列化和反序列化工具函数
 */

/**
 * BigInt的JSON序列化器
 * 将BigInt类型转换为字符串形式以便在JSON中使用
 * 
 * @param _key 属性键名
 * @param value 属性值
 * @returns 序列化后的值
 */
export function bigintReplacer(_key: string, value: any): any {
    // 检测BigInt类型并转换为字符串
    if (typeof value === 'bigint') {
      return {
        type: 'bigint',
        value: value.toString()
      };
    }
    
    // 保持其他类型不变
    return value;
  }
  
  /**
   * BigInt的JSON反序列化器
   * 将字符串形式的BigInt转换回BigInt类型
   * 
   * @param _key 属性键名
   * @param value 属性值
   * @returns 反序列化后的值
   */
  export function bigintReviver(_key: string, value: any): any {
    // 检测特殊标记的BigInt对象
    if (value && typeof value === 'object' && value.type === 'bigint') {
      return BigInt(value.value);
    }
    
    // 自动检测数字字符串并尝试转换
    if (typeof value === 'string' && /^-?\d+n$/.test(value)) {
      return BigInt(value.slice(0, -1));
    }
    
    // 保持其他类型不变
    return value;
  }
  
  /**
   * 安全的JSON序列化函数
   * 处理包含BigInt的对象
   * 
   * @param data 要序列化的数据
   * @returns 序列化后的JSON字符串
   */
  export function safeStringify(data: any): string {
    return JSON.stringify(data, bigintReplacer);
  }
  
  /**
   * 安全的JSON反序列化函数
   * 处理包含BigInt的JSON字符串
   * 
   * @param text 要反序列化的JSON字符串
   * @returns 反序列化后的对象
   */
  export function safeParse(text: string): any {
    return JSON.parse(text, bigintReviver);
  }
  
  /**
   * 使用示例:
   * 
   * // 序列化
   * const data = { amount: 123456789012345678901234567890n };
   * const jsonString = safeStringify(data);
   * localStorage.setItem('data', jsonString);
   * 
   * // 反序列化
   * const retrievedJson = localStorage.getItem('data');
   * const retrievedData = safeParse(retrievedJson);
   * console.log(typeof retrievedData.amount); // 'bigint'
   */