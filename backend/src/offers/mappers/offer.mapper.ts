import { Injectable } from '@nestjs/common';
import type { Offer, Prisma } from '@prisma/client';
import { toNullableNumber } from '../../leads/mappers/lead.mapper';
import { OfferDto } from '../dto/offer.dto';
import { computeOfferFinancials } from '../utils/offer-financials.util';

export type OfferWithRelations = Offer & {
  property: {
    id: string;
    title: string;
    project: {
      id: string;
      name: string;
      developerName: string;
    };
  };
  createdBy: {
    id: string;
    fullName: string;
  };
};

/** Relations loaded for every offer returned as an OfferDto. */
export const OFFER_INCLUDE = {
  property: {
    select: {
      id: true,
      title: true,
      project: { select: { id: true, name: true, developerName: true } },
    },
  },
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.OfferInclude;

@Injectable()
export class OfferMapper {
  toDto(offer: OfferWithRelations): OfferDto {
    const totalPrice = Number(offer.totalPrice);
    const downPaymentAmount = Number(offer.downPaymentAmount);
    const maintenanceDeposit = toNullableNumber(offer.maintenanceDeposit);

    const { downPaymentPercent, monthlyInstallment } = computeOfferFinancials({
      totalPrice,
      downPaymentAmount,
      installmentYears: offer.installmentYears,
      maintenanceDeposit,
    });

    return {
      id: offer.id,
      leadId: offer.leadId,
      property: {
        id: offer.property.id,
        title: offer.property.title,
        project: {
          id: offer.property.project.id,
          name: offer.property.project.name,
          developerName: offer.property.project.developerName,
        },
      },
      version: offer.version,
      unitCode: offer.unitCode ?? null,
      floor: offer.floor ?? null,
      areaSqm: offer.areaSqm,
      totalPrice,
      downPaymentAmount,
      downPaymentPercent,
      installmentYears: offer.installmentYears,
      monthlyInstallment,
      discountPercent: toNullableNumber(offer.discountPercent),
      maintenanceDeposit,
      deliveryDate: offer.deliveryDate ?? null,
      paymentPlanNotes: offer.paymentPlanNotes ?? null,
      status: offer.status,
      clientResponseNote: offer.clientResponseNote ?? null,
      respondedAt: offer.respondedAt ?? null,
      createdBy: {
        id: offer.createdBy.id,
        fullName: offer.createdBy.fullName,
      },
      createdAt: offer.createdAt,
    };
  }
}
