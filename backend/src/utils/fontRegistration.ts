import { registerFont } from 'canvas';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { logger, logInfo, logWarn, logError, logDebug } from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 字体注册状态管理
interface FontRegistrationStatus {
  registered: boolean;
  fontFamily: string;
  fontPath: string;
  error?: string;
  fallbackUsed: boolean;
}

class FontRegistrationManager {
  private static instance: FontRegistrationManager;
  private registrationStatus: Map<string, FontRegistrationStatus> = new Map();
  private readonly fontConfigs = {
    Inter: {
      family: 'Inter',
      paths: [
        // 生产环境路径
    path.join(process.cwd(), 'dist/assets/fonts/Inter-Regular.ttf'),
        // 开发环境路径
    path.join(process.cwd(), 'src/assets/fonts/Inter-Regular.ttf'),
    // 备用路径
    path.join(__dirname, '../assets/fonts/Inter-Regular.ttf'),
    path.join(__dirname, '../../assets/fonts/Inter-Regular.ttf'),
      ],
      fallback: 'Arial, sans-serif'
    }
  };

  private constructor() {}

  public static getInstance(): FontRegistrationManager {
    if (!FontRegistrationManager.instance) {
      FontRegistrationManager.instance = new FontRegistrationManager();
    }
    return FontRegistrationManager.instance;
  }

  /**
   * 检查字体文件是否有效
   */
  private validateFontFile(fontPath: string): boolean {
    try {
      if (!fs.existsSync(fontPath)) {
        return false;
      }

      const stats = fs.statSync(fontPath);
      const sizeInKB = stats.size / 1024;

      // 检查文件大小（Inter-Regular.ttf 正常应该在 100KB-500KB 之间）
      if (sizeInKB < 50 || sizeInKB > 2000) {
        logWarn(`字体文件大小异常: ${sizeInKB.toFixed(2)}KB`, { 
          fontPath, 
          expectedSize: '50KB-2000KB',
          actualSize: `${sizeInKB.toFixed(2)}KB`
        });
        return false;
      }

      // 检查文件头部是否为 TTF 格式
      const buffer = fs.readFileSync(fontPath);
      const header = buffer.slice(0, 4);
      const ttfSignature = Buffer.from([0x00, 0x01, 0x00, 0x00]); // TTF 文件签名
      const otfSignature = Buffer.from([0x4F, 0x54, 0x54, 0x4F]); // OTF 文件签名

      if (!header.equals(ttfSignature) && !header.equals(otfSignature)) {
        logWarn(`字体文件格式无效`, { 
          fontPath, 
          expectedFormat: 'TTF/OTF',
          actualHeader: header.toString('hex')
        });
        return false;
      }

      return true;
    } catch (error) {
      logWarn(`验证字体文件时出错`, { 
        fontPath, 
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * 注册单个字体
   */
  private registerFont(fontName: string, config: any): FontRegistrationStatus {
    const status: FontRegistrationStatus = {
      registered: false,
      fontFamily: config.family,
      fontPath: '',
      fallbackUsed: false
    };

    // 尝试所有可能的字体路径
    for (const fontPath of config.paths) {
      logDebug(`尝试注册字体路径`, { 
        fontPath, 
        exists: fs.existsSync(fontPath),
        fontName 
      });
      
      if (this.validateFontFile(fontPath)) {
        try {
          registerFont(fontPath, { family: config.family });
          status.registered = true;
          status.fontPath = fontPath;
          
          logInfo(`${fontName} 字体注册成功`, { 
            fontPath, 
            fontFamily: config.family 
          });
          
          return status;
      } catch (error) {
          logWarn(`registerFont 失败`, { 
            fontPath, 
            fontName,
            error: error instanceof Error ? error.message : String(error)
          });
          
          // Windows 系统特殊处理
          if (process.platform === 'win32') {
            logInfo(`Windows 系统检测到字体注册失败，将使用系统字体作为备选`, { 
              fontName, 
              platform: process.platform 
            });
            status.fallbackUsed = true;
            status.registered = true; // 标记为已处理，避免重复尝试
            return status;
          }
          
          continue; // 尝试下一个路径
        }
      }
    }

    // 所有路径都失败，使用 fallback
    logWarn(`无法注册 ${fontName} 字体，使用系统字体作为备选`, { 
      fontName, 
      attemptedPaths: config.paths 
    });
    status.fallbackUsed = true;
    status.registered = true;
    status.error = '所有字体路径都失败，使用系统字体';
    
    return status;
  }

  /**
   * 注册所有字体
   */
  public registerAllFonts(): void {
    logInfo('开始注册字体', { 
      totalFonts: Object.keys(this.fontConfigs).length,
      fonts: Object.keys(this.fontConfigs)
    });
    
    for (const [fontName, config] of Object.entries(this.fontConfigs)) {
      const status = this.registerFont(fontName, config);
      this.registrationStatus.set(fontName, status);
    }
    
    this.logRegistrationSummary();
  }

  /**
   * 获取字体注册状态
   */
  public getFontStatus(fontName: string): FontRegistrationStatus | undefined {
    return this.registrationStatus.get(fontName);
  }

  /**
   * 获取所有字体状态
   */
  public getAllFontStatus(): Map<string, FontRegistrationStatus> {
    return new Map(this.registrationStatus);
  }

  /**
   * 检查字体是否已注册
   */
  public isFontRegistered(fontName: string): boolean {
    const status = this.registrationStatus.get(fontName);
    return status?.registered || false;
  }

  /**
   * 获取字体 CSS 样式
   */
  public getFontCSS(fontName: string): string {
    const status = this.registrationStatus.get(fontName);
    if (!status) {
      return '';
    }

    if (status.registered && !status.fallbackUsed) {
      return `font-family: '${status.fontFamily}', ${this.fontConfigs[fontName as keyof typeof this.fontConfigs]?.fallback || 'sans-serif'};`;
    } else {
      return `font-family: ${this.fontConfigs[fontName as keyof typeof this.fontConfigs]?.fallback || 'sans-serif'};`;
    }
  }

  /**
   * 记录注册摘要
   */
  private logRegistrationSummary(): void {
    const summary = {
      total: this.registrationStatus.size,
      registered: 0,
      fallback: 0,
      failed: 0,
      details: [] as any[]
    };
    
    for (const [fontName, status] of this.registrationStatus) {
      if (status.registered && !status.fallbackUsed) {
        summary.registered++;
        summary.details.push({
          fontName,
          status: 'registered',
          fontPath: status.fontPath
        });
      } else if (status.fallbackUsed) {
        summary.fallback++;
        summary.details.push({
          fontName,
          status: 'fallback',
          error: status.error
        });
      } else {
        summary.failed++;
        summary.details.push({
          fontName,
          status: 'failed',
          error: status.error
        });
      }
    }
    
    logInfo('字体注册摘要', summary);
  }

  /**
   * 健康检查
   */
  public healthCheck(): { status: 'healthy' | 'warning' | 'error'; details: any } {
    const registeredFonts = Array.from(this.registrationStatus.values()).filter(s => s.registered && !s.fallbackUsed);
    const fallbackFonts = Array.from(this.registrationStatus.values()).filter(s => s.fallbackUsed);
    const failedFonts = Array.from(this.registrationStatus.values()).filter(s => !s.registered);

    if (failedFonts.length > 0) {
      return {
        status: 'error',
        details: {
          registered: registeredFonts.length,
          fallback: fallbackFonts.length,
          failed: failedFonts.length,
          errors: failedFonts.map(f => f.error)
        }
      };
    } else if (fallbackFonts.length > 0) {
      return {
        status: 'warning',
        details: {
          registered: registeredFonts.length,
          fallback: fallbackFonts.length,
          failed: failedFonts.length
        }
      };
    } else {
      return {
        status: 'healthy',
        details: {
          registered: registeredFonts.length,
          fallback: fallbackFonts.length,
          failed: failedFonts.length
        }
      };
    }
  }
}

// 导出单例实例
const fontManager = FontRegistrationManager.getInstance();

// 兼容性导出
export function registerInterFont(): void {
  fontManager.registerAllFonts();
}

export function getFontStatus(fontName: string) {
  return fontManager.getFontStatus(fontName);
}

export function isFontRegistered(fontName: string): boolean {
  return fontManager.isFontRegistered(fontName);
}

export function getFontCSS(fontName: string): string {
  return fontManager.getFontCSS(fontName);
}

export function getFontHealthCheck() {
  return fontManager.healthCheck();
}

// 默认导出管理器实例
export default fontManager; 