import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as maxmind from 'maxmind';
import { CountryResponse } from 'maxmind';
import { resolve } from 'path';

@Injectable()
export class GeolocationService implements OnModuleInit {
  private readonly logger = new Logger(GeolocationService.name);
  private dbReader: maxmind.Reader<CountryResponse> | null = null;
  
  // Define la ruta a tu archivo .mmdb
  private dbPath = resolve(
    __dirname, 
    '../../geolocation', 
    'resources/GeoLite2-Country.mmdb',
  );

  constructor() {}

  /**
   * Este hook de NestJS se ejecuta automáticamente
   * cuando el módulo ha sido inicializado.
   */
  async onModuleInit() {
    await this.loadDatabase();
  }

  /**
   * Carga la base de datos de MaxMind desde el archivo.
   */
  async loadDatabase(): Promise<void> {
    try {
      this.logger.log(`Cargando base de datos GeoIP desde: ${this.dbPath}`);
      const lookup = await maxmind.open<CountryResponse>(this.dbPath);
      this.dbReader = lookup;
      this.logger.log('Base de datos GeoIP cargada correctamente.');
    } catch (error) {
      this.logger.error('Error al cargar la base de datos GeoIP:', error);
      this.dbReader = null;
    }
  }

  /**
   * Obtiene el país de la IP 
   */
  getCountryFromIp(ip: string): string | null {
    if (!this.dbReader || !ip) {
      if (!this.dbReader) {
        this.logger.warn('El lector de DB no está inicializado.');
      }
      return null;
    }

    try {
      const result = this.dbReader.get(ip);
      if (result && result.country && result.country.iso_code) {
        return result.country.iso_code; // ej. "US", "ES", "AR"
      }
      return null;
    } catch (error) {
      this.logger.warn(`No se pudo geolocalizar la IP: ${ip}`);
      return null;
    }
  }

  /**
   * Permite recargar la base de datos sin reiniciar el servidor.
   */
  async reloadDatabase(): Promise<void> {
    this.logger.log('Iniciando recarga de la base de datos GeoIP...');
    await this.loadDatabase();
  }
}
