import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  Project,
  Property,
  PropertyOption,
} from '@prisma/client';
import { ProjectSummaryDto } from '../dto/project-summary.dto';
import { PropertyDetailDto } from '../dto/property-detail.dto';
import { PropertyListItemDto } from '../dto/property-list-item.dto';
import { PropertyMatchDto } from '../dto/property-match.dto';
import { PropertyOptionDto } from '../dto/property-option.dto';

export type PropertyWithProject = Property & {
  project: Project;
};

export type PropertyOptionWithRelations = PropertyOption & {
  property: PropertyWithProject;
  sentBy: {
    id: string;
    fullName: string;
  };
};

/** Relations loaded for every property option returned as a PropertyOptionDto. */
export const PROPERTY_OPTION_INCLUDE = {
  property: { include: { project: true } },
  sentBy: { select: { id: true, fullName: true } },
} satisfies Prisma.PropertyOptionInclude;

@Injectable()
export class PropertyMapper {
  toProjectSummaryDto(project: Project): ProjectSummaryDto {
    return {
      id: project.id,
      name: project.name,
      developerName: project.developerName,
      city: project.city,
      area: project.area,
      description: project.description ?? null,
    };
  }

  toListItemDto(property: PropertyWithProject): PropertyListItemDto {
    return {
      id: property.id,
      title: property.title,
      propertyType: property.propertyType,
      bedrooms: property.bedrooms ?? null,
      bathrooms: property.bathrooms ?? null,
      areaSqm: property.areaSqm,
      priceMin: Number(property.priceMin),
      priceMax: Number(property.priceMax),
      downPaymentPercent: property.downPaymentPercent ?? null,
      installmentYears: property.installmentYears ?? null,
      finishing: property.finishing ?? null,
      deliveryDate: property.deliveryDate ?? null,
      isAvailable: property.isAvailable,
      description: property.description ?? null,
      imageUrls: property.imageUrls ?? [],
      project: this.toProjectSummaryDto(property.project),
      createdAt: property.createdAt,
      updatedAt: property.updatedAt,
    };
  }

  toDetailDto(property: PropertyWithProject): PropertyDetailDto {
    return this.toListItemDto(property);
  }

  toOptionDto(option: PropertyOptionWithRelations): PropertyOptionDto {
    return {
      id: option.id,
      leadId: option.leadId,
      propertyId: option.propertyId,
      channel: option.channel,
      sendCount: option.sendCount,
      firstSentAt: option.firstSentAt,
      lastSentAt: option.lastSentAt,
      feedback: option.feedback,
      feedbackNote: option.feedbackNote ?? null,
      feedbackAt: option.feedbackAt ?? null,
      property: this.toListItemDto(option.property),
      sentBy: {
        id: option.sentBy.id,
        fullName: option.sentBy.fullName,
      },
      createdAt: option.createdAt,
      updatedAt: option.updatedAt,
    };
  }

  toMatchDto(
    property: PropertyWithProject,
    score: number,
    reasons: string[],
    alreadyShared: boolean,
  ): PropertyMatchDto {
    return {
      property: this.toListItemDto(property),
      score,
      reasons,
      alreadyShared,
    };
  }
}
