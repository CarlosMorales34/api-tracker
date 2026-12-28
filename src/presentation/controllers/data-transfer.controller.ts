import { Request, Response } from 'express';
import { ExportUserDataUseCase } from '../../application/use-cases/data-transfer/export-user-data.use-case';
import { ImportUserDataUseCase } from '../../application/use-cases/data-transfer/import-user-data.use-case';
import { parseImportFile } from '../validators/data-transfer.validators';

export class DataTransferController {
  constructor(
    private readonly exportUserData: ExportUserDataUseCase,
    private readonly importUserData: ImportUserDataUseCase,
  ) {}

  export = async (req: Request, res: Response): Promise<void> => {
    const data = await this.exportUserData.execute(req.user!.id);
    res.setHeader('Content-Disposition', `attachment; filename="vitalis-${data.exportedAt.slice(0, 10)}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(data);
  };

  import = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.importUserData.execute(req.user!.id, parseImportFile(req.body)));
  };
}
